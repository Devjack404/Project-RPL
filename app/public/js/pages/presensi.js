/* Presensi Instruktur, offline-first (P-2, REQ-F03, REQ-N02). Modul ES kecil + Alpine store, tanpa kerangka besar.
   - Presensi disimpan dulu di IndexedDB (store "antrean") dengan sync_key unik per peserta per sesi.
   - Saat ada sinyal (event online, tombol Sinkronkan, atau tiap 10 detik) satu paket per sesi dikirim
     ke POST /api/v1/presensi/batch-sync. Data di HP baru dihapus setelah server menjawab sukses.
   - Server melewati sync_key yang sudah ada, jadi paket aman terkirim dua kali.
   - Service Worker (/sw.js) menyimpan halaman dan berkas aplikasi agar tetap terbuka tanpa sinyal.
   HP hanya menyimpan nama peserta dan status presensi, tidak pernah NIK (REQ-N01). */
import { openDB } from '/vendor/idb.js';

const ANTREAN = 'antrean';
const JADWAL = 'jadwal';
const dbJanji = openDB('dayamuda', 1, {
  upgrade(db) {
    db.createObjectStore(ANTREAN, { keyPath: 'sync_key' });
    db.createObjectStore(JADWAL, { keyPath: 'kunci' });
  },
});

const acak = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
const buatSyncKey = (kelasId, sesiId, pendaftaranId) => `K${kelasId}-S${sesiId}-P${pendaftaranId}-${acak()}`;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* tanpa SW halaman tetap jalan saat online */ });
}

document.addEventListener('alpine:init', () => {
  const Alpine = window.Alpine;

  // ---------- Store: antrean di HP dan sinkronisasi (dipakai bersama semua komponen) ----------
  Alpine.store('presensi', {
    sinyalBrowser: navigator.onLine,
    simulasiOffline: false,
    tertahan: 0,
    menyinkron: false,

    get online() { return this.sinyalBrowser && !this.simulasiOffline; },

    get pesanPita() {
      if (!this.online) {
        return this.tertahan > 0
          ? `${this.tertahan} presensi tersimpan di HP dan belum terkirim. Data aman.`
          : 'Presensi tetap bisa diisi dan disimpan di HP.';
      }
      return `${this.tertahan} presensi belum terkirim.`;
    },

    async init() {
      window.addEventListener('online', () => { this.sinyalBrowser = true; this.sinkronkan(); });
      window.addEventListener('offline', () => { this.sinyalBrowser = false; });
      await this.hitungTertahan();
      // Cadangan bila event online tidak muncul (sinyal lemah): coba lagi tiap 10 detik.
      setInterval(() => { if (this.tertahan && this.online) this.sinkronkan(); }, 10000);
      // Sinyal simulasi dinyalakan lagi → kirim.
      Alpine.effect(() => { if (this.online && this.tertahan) queueMicrotask(() => this.sinkronkan()); });
    },

    async hitungTertahan() {
      this.tertahan = await (await dbJanji).count(ANTREAN);
    },

    async pendingSesi(sesiId) {
      return (await (await dbJanji).getAll(ANTREAN)).filter((x) => x.sesi_id === sesiId);
    },

    /** Simpan daftar peserta + jadwal sesi (nama saja) saat online (P-2 langkah 1). */
    async simpanJadwal(data) {
      await (await dbJanji).put(JADWAL, { ...data, kunci: `${data.kelas_id}-${data.sesi_id}`, disimpan_pada: new Date().toISOString() });
    },

    /** Simpan presensi di HP dengan tanda belum terkirim. Satu item tertahan per peserta per sesi. */
    async simpan(items) {
      const db = await dbJanji;
      const tx = db.transaction(ANTREAN, 'readwrite');
      const lama = await tx.store.getAll();
      for (const it of items) {
        lama.filter((x) => x.sesi_id === it.sesi_id && x.pendaftaran_id === it.pendaftaran_id)
          .forEach((x) => tx.store.delete(x.sync_key));
        tx.store.put(it);
      }
      await tx.done;
      await this.hitungTertahan();
    },

    /** Kirim semua yang tertahan, satu paket per kelas+sesi. Aman dipanggil berulang. */
    async sinkronkan(dariTombol) {
      if (this.menyinkron) return;
      if (!this.online) { if (dariTombol) window.M3.snackbar('Masih tanpa sinyal. Data tetap aman di HP.'); return; }
      this.menyinkron = true;
      const db = await dbJanji;
      const semua = await db.getAll(ANTREAN);
      if (!semua.length) {
        this.menyinkron = false;
        if (dariTombol) window.M3.snackbar('Semua presensi sudah terkirim.');
        return;
      }
      const paket = new Map();
      for (const it of semua) {
        const k = `${it.kelas_id}-${it.sesi_id}`;
        if (!paket.has(k)) paket.set(k, []);
        paket.get(k).push(it);
      }
      let terkirim = 0;
      const ditolak = [];
      try {
        for (const items of paket.values()) {
          const { kelas_id, sesi_id } = items[0];
          const res = await fetch('/api/v1/presensi/batch-sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              kelas_id, sesi_id,
              presensi_items: items.map((x) => ({
                pendaftaran_id: x.pendaftaran_id, status_hadir: x.status_hadir, sync_key: x.sync_key,
                dicatat_pada: x.dicatat_pada, ...(x.alasan_koreksi ? { alasan_koreksi: x.alasan_koreksi } : {}),
              })),
            }),
          });
          const body = await res.json().catch(() => null);
          if (res.status === 401) {
            window.M3.snackbar('Sesi login habis. Presensi tetap aman di HP; masuk lagi untuk mengirim.', {
              duration: 8000,
              action: { label: 'Masuk', onClick: () => { location.href = '/staf/masuk?ke=' + encodeURIComponent(location.pathname + location.search); } },
            });
            return;
          }
          if (!res.ok || !body || !body.data) {
            // Data tetap di HP; dicoba lagi nanti.
            window.M3.snackbar((body && body.error && body.error.message) || 'Presensi belum terkirim. Dicoba lagi otomatis.');
            continue;
          }
          const tx = db.transaction(ANTREAN, 'readwrite');
          items.forEach((x) => tx.store.delete(x.sync_key));
          await tx.done;
          const tolakKey = new Set(body.data.ditolak.map((d) => d.sync_key));
          ditolak.push(...body.data.ditolak);
          terkirim += items.length - tolakKey.size;
          window.dispatchEvent(new CustomEvent('presensi-terkirim', {
            detail: { sesi_id, diterima: items.filter((x) => !tolakKey.has(x.sync_key)), ditolak: body.data.ditolak },
          }));
        }
      } catch {
        window.M3.snackbar('Tidak bisa menghubungi server. Presensi tetap aman di HP.');
      } finally {
        this.menyinkron = false;
        await this.hitungTertahan();
      }
      if (ditolak.length) {
        window.M3.snackbar(`${ditolak.length} presensi ditolak server: ${ditolak[0].pesan}`, { duration: 8000 });
      } else if (terkirim) {
        window.M3.snackbar(`${terkirim} presensi terkirim ke server.`);
      }
    },
  });

  // ---------- Komponen halaman satu sesi ----------
  Alpine.data('presensi', (cfg) => {
    const isian = {};
    const server = {};
    cfg.peserta.forEach((p) => { isian[p.id] = p.status; server[p.id] = p.status; });

    return {
      isian,
      server,                   // status yang sudah tersimpan di server
      tersimpan: { ...server }, // status terakhir yang disimpan (HP atau server)
      lokal: {},                // peserta yang tersimpan di HP dan belum terkirim
      koreksi: [],
      alasanKoreksi: '',

      async init() {
        if (!cfg.sesiId) return;
        const store = Alpine.store('presensi');
        if (store.online) {
          store.simpanJadwal({ kelas_id: cfg.kelasId, sesi_id: cfg.sesiId, peserta: cfg.peserta.map((p) => p.id) }).catch(() => {});
        }
        // Tampilkan lagi presensi yang masih tertahan di HP untuk sesi ini.
        for (const it of await store.pendingSesi(cfg.sesiId)) {
          if (!(it.pendaftaran_id in this.isian)) continue;
          this.isian[it.pendaftaran_id] = it.status_hadir;
          this.tersimpan[it.pendaftaran_id] = it.status_hadir;
          this.lokal[it.pendaftaran_id] = true;
        }
        window.addEventListener('presensi-terkirim', (e) => {
          if (e.detail.sesi_id !== cfg.sesiId) return;
          e.detail.diterima.forEach((x) => { this.server[x.pendaftaran_id] = x.status_hadir; delete this.lokal[x.pendaftaran_id]; });
          // Yang ditolak dikembalikan ke status server agar layar sesuai data sebenarnya.
          e.detail.ditolak.forEach((d) => {
            if (d.pendaftaran_id == null) return;
            delete this.lokal[d.pendaftaran_id];
            this.isian[d.pendaftaran_id] = this.server[d.pendaftaran_id];
            this.tersimpan[d.pendaftaran_id] = this.server[d.pendaftaran_id];
          });
        });
      },

      // Pintasan keyboard di layar lebar: H/I/A mengisi status baris yang sedang fokus lalu pindah ke
      // peserta berikutnya. Panah kiri/kanan dan Tab tetap bawaan radio. Ctrl+S menyimpan.
      pintas(e, id) {
        if (e.ctrlKey || e.metaKey || e.altKey || e.target.disabled) return;
        const kode = { h: 'HADIR', i: 'IZIN', a: 'ALFA' }[e.key.toLowerCase()];
        if (!kode) return;
        e.preventDefault();
        this.isian[id] = kode;
        const baris = e.target.closest('li');
        const lanjut = baris && baris.nextElementSibling && baris.nextElementSibling.querySelector('input:checked, input');
        if (lanjut) lanjut.focus();
      },

      // Peserta yang hasilnya sudah disahkan tidak bisa diisi (cfg.terkunci = statusnya saja), tetapi tetap dihitung.
      hitung(code) {
        return Object.keys(this.isian).filter((id) => this.isian[id] === code).length
          + (cfg.terkunci || []).filter((s) => (s || null) === code).length;
      },

      semuaHadir() {
        const diubah = Object.keys(this.isian).filter((id) => !this.isian[id]);
        if (!diubah.length) { window.M3.snackbar('Semua peserta sudah diisi.'); return; }
        diubah.forEach((id) => { this.isian[id] = 'HADIR'; });
        window.M3.snackbar(`${diubah.length} peserta ditandai hadir. Belum disimpan.`, {
          action: { label: 'Urungkan', onClick: () => diubah.forEach((id) => { this.isian[id] = null; }) },
        });
      },

      simpan() {
        const berubah = Object.keys(this.isian).filter((id) => this.isian[id] && this.isian[id] !== this.tersimpan[id]);
        if (!berubah.length) {
          const kosong = this.hitung(null);
          window.M3.snackbar(kosong ? `${kosong} peserta belum diisi.` : 'Tidak ada perubahan untuk disimpan.');
          return;
        }
        this.koreksi = berubah.filter((id) => this.server[id] && this.server[id] !== this.isian[id]);
        if (this.koreksi.length) {
          this.alasanKoreksi = '';
          window.M3.openDialog('dlg-koreksi');
          return;
        }
        this.simpanKeHp(berubah, '');
      },

      konfirmasiKoreksi(e) {
        if (!e.submitter || e.submitter.value !== 'ok') return;
        const alasan = this.alasanKoreksi.trim();
        if (!alasan) {
          e.preventDefault();
          const field = e.target.querySelector('[data-field="alasan_koreksi"]');
          field.classList.add('field-error');
          field.querySelector('[data-support]').textContent = 'Alasan koreksi wajib diisi.';
          this.$refs.alasanKoreksi.focus();
          return;
        }
        const berubah = Object.keys(this.isian).filter((id) => this.isian[id] && this.isian[id] !== this.tersimpan[id]);
        this.simpanKeHp(berubah, alasan);
      },

      async simpanKeHp(ids, alasan) {
        const store = Alpine.store('presensi');
        const sekarang = new Date().toISOString(); // waktu dicatat di HP (presensi.dicatat_pada)
        const items = ids.map((id) => {
          const pid = Number(id);
          return {
            sync_key: buatSyncKey(cfg.kelasId, cfg.sesiId, pid),
            kelas_id: cfg.kelasId,
            sesi_id: cfg.sesiId,
            pendaftaran_id: pid,
            status_hadir: this.isian[id],
            dicatat_pada: sekarang,
            alasan_koreksi: this.server[id] && this.server[id] !== this.isian[id] ? alasan : '',
          };
        });
        try {
          await store.simpan(items);
        } catch {
          window.M3.snackbar('Gagal menyimpan di HP. Coba lagi.');
          return;
        }
        items.forEach((it) => { this.tersimpan[it.pendaftaran_id] = it.status_hadir; this.lokal[it.pendaftaran_id] = true; });
        const kosong = this.hitung(null);
        const sisa = kosong ? ` ${kosong} peserta belum diisi.` : '';
        if (!store.online) {
          window.M3.snackbar(`${items.length} presensi disimpan di HP. Terkirim otomatis saat ada sinyal.${sisa}`);
          return;
        }
        await store.sinkronkan();
        if (sisa) window.M3.snackbar(sisa.trim());
      },
    };
  });
});
