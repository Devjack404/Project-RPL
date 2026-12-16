/* Antrean seleksi: keputusan dikirim ke PATCH /api/v1/seleksi/{id} (REQ-F02, REQ-D01).
   Keputusan final: tidak ada tombol Urungkan. Galat 409 dari server (kuota baru penuh,
   sudah diputuskan Selektor lain) ditampilkan di dialog lalu antrean dimuat ulang. */
(function () {
  'use strict';

  var JUDUL = {
    ERR_QUOTA_FULL: 'Kuota baru saja penuh',
    ERR_ALREADY_DECIDED: 'Sudah diputuskan',
    ERR_CLASS_NOT_OPEN: 'Kelas tidak membuka pendaftaran',
    ERR_NOT_FOUND: 'Pendaftaran tidak ditemukan',
  };
  var PESAN_SIMPAN = 'dm.pesan';

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('antrean', function (cfg) {
      return {
        kuota: cfg.kuota,
        terisi: cfg.terisi,
        jumlah: cfg.jumlah,
        // REQ-F10: peringatan bila peserta diterima < 20 (hanya saat kelas DIBUKA / KUOTA_PENUH; tidak memblokir).
        cekPeringatan: !!cfg.cekPeringatan,
        ambang: cfg.ambang || 20,
        target: { id: null, nama: '' },
        alasan: '',
        sibuk: false,
        galat: { judul: '', isi: '' },
        // Layar expanded: pendaftar yang ringkasannya tampil di panel kanan (NIK tetap tersamar).
        pilih: cfg.pertama || null,
        rinci: cfg.rinci || {},

        init: function () {
          // Pesan dari halaman sebelumnya (detail → antrean, atau muat ulang setelah kuota penuh).
          var pesan = sessionStorage.getItem(PESAN_SIMPAN);
          if (pesan) {
            sessionStorage.removeItem(PESAN_SIMPAN);
            setTimeout(function () { window.M3.snackbar(pesan); }, 300);
          }
        },

        buka: function (id, aksi) {
          if (this.sibuk) return;
          this.target = { id: id, nama: cfg.nama[id] };
          this.alasan = '';
          this.tandaiAlasan(null);
          window.M3.openDialog(aksi === 'tolak' ? 'dlg-tolak' : 'dlg-setujui');
        },

        // Di layar ≥ 840 px klik nama memilih baris (panel kanan); di HP tautan tetap membuka halaman detail.
        // Ctrl/⌘/Shift-klik tetap membuka tautan seperti biasa.
        pilihBaris: function (e, id) {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
          if (!window.matchMedia('(min-width: 840px)').matches) return;
          e.preventDefault();
          this.pilih = id;
        },

        pakaiAlasan: function (teks) {
          this.alasan = teks;
          this.$refs.alasan.focus();
        },

        tandaiAlasan: function (pesan) {
          var field = document.querySelector('#dlg-tolak [data-field="alasan"]');
          if (!field) return;
          field.classList.toggle('field-error', !!pesan);
          field.querySelector('[data-support]').textContent = pesan || 'Wajib diisi, maksimal 255 karakter.';
          if (this.$refs.alasan) {
            if (pesan) this.$refs.alasan.setAttribute('aria-invalid', 'true');
            else this.$refs.alasan.removeAttribute('aria-invalid');
          }
        },

        tolak: function (e) {
          if (!e.submitter || e.submitter.value !== 'ok') return; // Batal
          if (!this.alasan.trim()) {
            e.preventDefault(); // dialog tetap terbuka
            this.tandaiAlasan('Alasan penolakan wajib diisi.');
            this.$refs.alasan.focus();
            return;
          }
          this.kirim({ keputusan: 'TOLAK', alasan_penolakan: this.alasan.trim() }, 'Pendaftaran ' + this.target.nama + ' ditolak.');
        },

        setujui: function (e) {
          if (!e.submitter || e.submitter.value !== 'ok') return;
          this.kirim({ keputusan: 'SETUJUI' }, this.target.nama + ' disetujui.');
        },

        kirim: function (data, pesanBerhasil) {
          var self = this;
          var id = self.target.id;
          self.sibuk = true;
          fetch('/api/v1/seleksi/' + encodeURIComponent(id), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(data),
          }).then(function (res) {
            return res.json().catch(function () { return null; }).then(function (body) { return { res: res, body: body }; });
          }).then(function (r) {
            var hasil = r.body && r.body.data;
            var err = r.body && r.body.error;
            if (r.res.ok && hasil) {
              var pesan = pesanBerhasil;
              if (hasil.ditolak_otomatis > 0) {
                pesan += ' Kuota penuh: ' + hasil.ditolak_otomatis + ' pendaftar lain ditolak otomatis.';
              } else if (hasil.kuota_penuh && hasil.status_pendaftaran === 'DISETUJUI') {
                pesan += ' Kuota kelas kini penuh.';
              }
              if (cfg.kembali || hasil.ditolak_otomatis > 0) {
                sessionStorage.setItem(PESAN_SIMPAN, pesan);
                window.location.href = cfg.kembali || window.location.href;
                return;
              }
              self.sibuk = false;
              self.terisi = hasil.kuota_disetujui;
              self.selesai(id, pesan);
              return;
            }
            self.sibuk = false;
            if (r.res.status === 401) {
              window.location.href = '/staf/masuk?ke=' + encodeURIComponent(window.location.pathname + window.location.search);
              return;
            }
            if (err && JUDUL[err.code]) {
              self.galat = { judul: JUDUL[err.code], isi: err.message };
              window.M3.openDialog('dlg-galat');
              return;
            }
            window.M3.snackbar(err ? err.message : 'Keputusan belum tersimpan. Coba lagi.');
          }).catch(function () {
            self.sibuk = false;
            window.M3.snackbar('Tidak bisa menghubungi server. Keputusan belum tersimpan.');
          });
        },

        muatUlang: function () {
          window.location.href = cfg.kembali || window.location.href;
        },

        // Kartu keluar dengan animasi (emphasized accelerate), lalu dihapus dari daftar.
        selesai: function (id, pesan) {
          var self = this;
          var el = document.getElementById('a-' + id);
          this.jumlah -= 1;
          if (this.pilih === id) {
            // Pilih baris berikutnya (atau sebelumnya) agar panel tidak kosong.
            var lain = el && (el.nextElementSibling || el.previousElementSibling);
            this.pilih = lain ? Number(lain.id.slice(2)) : null;
          }
          window.M3.snackbar(pesan);
          if (!el) return;
          var h = el.offsetHeight;
          window.M3.animate(el, [
            { opacity: 1, transform: 'none', height: h + 'px', marginBottom: '0px' },
            { opacity: 0, transform: 'translateX(32px)', height: '0px', marginBottom: '-12px', paddingTop: 0, paddingBottom: 0 },
          ], { duration: window.M3.duration.medium2, easing: window.M3.easing.emphasizedAccel }).then(function () {
            el.remove();
            self.nomorUlang();
          });
        },

        nomorUlang: function () {
          var self = this;
          document.querySelectorAll('[id^="a-"] [aria-label^="Urutan"]').forEach(function (b, i) {
            b.textContent = i + 1;
            b.setAttribute('aria-label', 'Urutan ' + (i + 1));
            var rid = Number(b.closest('[id^="a-"]').id.slice(2));
            if (self.rinci[rid]) self.rinci[rid].urut = i + 1;
          });
        },
      };
    });
  });
})();
