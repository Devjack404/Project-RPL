// Halaman EJS. Semua halaman tersambung ke basis data; lib/sample-data.js hanya dipakai
// pratinjau tanda terima (?contoh=1).
const express = require('express');
const data = require('../lib/sample-data');
const { kelasPublik } = require('../services/kelas');
const seleksi = require('../services/seleksi');
const presensi = require('../services/presensi');
const evaluasi = require('../services/evaluasi');
const pemuda = require('../services/pemuda');
const surat = require('../services/surat');
const pin = require('../services/pin');
const { formatWaktu } = require('../lib/waktu');
const { halamanPeran, berandaPeran, jalurAman } = require('../middleware/peran');

// Membuat daftar chip "keadaan contoh" untuk pemilih prototipe.
const states = (base, current, list) =>
  list.map(([key, label]) => ({ href: key ? `${base}?contoh=${key}` : base, label, active: (current || '') === key }));

function halamanRouter({ pool, cfg, jam }) {
  const r = express.Router();

  // ---- Login staf (UC-01). Formulir mengirim JSON ke POST /api/v1/auth/masuk. ----
  r.get('/masuk', (req, res) => {
    const ke = jalurAman(req.query.ke);
    if (req.pengguna) return res.redirect(ke || berandaPeran(req.pengguna.peran));
    res.set('Cache-Control', 'no-store');
    return res.render('pages/masuk', { title: 'Masuk staf', ke, scripts: ['/js/pages/masuk.js'] });
  });

  // Keluar lewat formulir POST biasa (tanpa JavaScript). Cookie SameSite=Strict menahan permintaan dari situs lain.
  r.post('/keluar', (req, res, next) => {
    const pemudaKeluar = Boolean(req.peserta) && !req.pengguna;
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie(cfg.sesi.nama, { httpOnly: true, sameSite: 'strict', secure: cfg.sesi.cookieSecure });
      return res.redirect(303, pemudaKeluar ? '/pemuda/masuk' : '/masuk');
    });
  });

  // Beranda: staf ke halaman awal perannya, Pemuda yang sudah masuk ke statusnya, tamu ke pendaftaran publik.
  // (Halaman peta "Prototipe DayaMuda" dan katalog /komponen dihapus 12 Des 2026 atas keputusan Deveror.)
  r.get('/', (req, res) => {
    if (req.pengguna) return res.redirect(berandaPeran(req.pengguna.peran));
    if (req.peserta) return res.redirect('/pemuda/status');
    return res.redirect('/pendaftaran');
  });

  // ---- Pendaftaran pemuda (publik) ----
  r.get('/pendaftaran', async (req, res, next) => {
    try {
      const KELAS = await kelasPublik(pool);
      const pertamaDibuka = KELAS.find((k) => k.status === 'DIBUKA');
      const contoh = req.query.contoh || '';
      const form = { kelas: pertamaDibuka ? String(pertamaDibuka.id) : '', nama: '', nik: '', tanggal_lahir: '', jk: '', dusun: '', wa: '', persetujuan: false };
      const errors = {};
      let alert = null;
      if (contoh === 'terkirim') return res.redirect('/pendaftaran/terkirim?contoh=1');
      const isi = { nama: 'Budi Santoso', jk: 'L', dusun: 'Dusun II / RW 03', wa: '081234567890' };

      // Keadaan contoh untuk meninjau tampilan galat (prototipe); pemeriksaan sebenarnya di server.
      switch (contoh) {
        case 'nik':
          Object.assign(form, isi, { nik: '330212281005001', tanggal_lahir: '2005-10-28', persetujuan: true });
          errors.nik = 'NIK harus 16 angka. Yang terisi baru 15 angka.';
          break;
        case 'nik-cocok':
          Object.assign(form, isi, { nik: '3302122810050012', tanggal_lahir: '2005-10-18', persetujuan: true });
          errors.nik = 'Tanggal lahir di NIK tidak cocok dengan tanggal lahir atau jenis kelamin yang diisi. Periksa lagi KTP/KK.';
          break;
        case 'usia':
          Object.assign(form, isi, { nik: '3302121403090012', tanggal_lahir: '2009-03-14', persetujuan: true });
          errors.tanggal_lahir = 'Pendaftar wajib berusia 18 hingga 29 tahun.';
          break;
        case 'duplikat':
          Object.assign(form, isi, { nik: '3302122810050012', tanggal_lahir: '2005-10-28', persetujuan: true });
          alert = { tone: 'error', icon: 'error', title: 'Sudah terdaftar di kelas ini',
            text: 'NIK yang diisi sudah dipakai mendaftar kelas Menjahit Dasar. Satu orang hanya bisa mendaftar sekali di kelas yang sama. Cek status dengan kode peserta dan PIN.' };
          break;
        case 'persetujuan':
          Object.assign(form, isi, { nik: '3302122810050012', tanggal_lahir: '2005-10-28' });
          errors.persetujuan = 'Centang persetujuan data untuk melanjutkan.';
          break;
        case 'batas':
          Object.assign(form, isi, { nik: '3302122810050012', tanggal_lahir: '2005-10-28', persetujuan: true });
          alert = { tone: 'error', icon: 'schedule', title: 'Terlalu banyak pengajuan',
            text: `Ada ${cfg.batasDaftar.maks} pengajuan dari jaringan ini dalam ${cfg.batasDaftar.menit} menit terakhir. Coba lagi sebentar lagi, atau minta bantuan Selektor.` };
          break;
        case 'wilayah':
          Object.assign(form, isi, { nik: '3374122810050012', tanggal_lahir: '2005-10-28', persetujuan: true });
          break;
        default:
          break;
      }

      return res.render('pages/pendaftaran', {
        title: 'Daftar pelatihan', form, errors, alert, contoh, KELAS, DESA: cfg.desa, terima: null,
        states: states('/pendaftaran', contoh, [
          ['', 'Kosong'], ['nik', 'NIK kurang angka'], ['nik-cocok', 'NIK tak cocok'], ['usia', 'Usia di luar 18–29'],
          ['wilayah', 'Wilayah beda'], ['duplikat', 'Sudah terdaftar'], ['persetujuan', 'Tanpa persetujuan'],
          ['batas', 'Batas pengajuan'], ['terkirim', 'Berhasil'],
        ]),
        scripts: ['/js/pages/pendaftaran.js'],
      });
    } catch (err) { return next(err); }
  });

  // Tanda terima: diambil dari sesi agar kode peserta tidak lewat alamat URL.
  r.get('/pendaftaran/terkirim', (req, res) => {
    let t = req.session && req.session.tandaTerima;
    if (!t && req.query.contoh) {
      t = { kode_peserta: data.PEMUDA.kode, nama: data.PEMUDA.nama, nama_kelas: 'Menjahit Dasar', created_at: '2026-12-10T11:45:00.000Z', peringatan: [] };
    }
    if (!t) return res.redirect('/pendaftaran');
    res.set('Cache-Control', 'no-store');
    return res.render('pages/pendaftaran', {
      title: 'Pendaftaran terkirim', contoh: 'terkirim', form: {}, errors: {}, alert: null, KELAS: [], DESA: cfg.desa,
      terima: { ...t, waktu: formatWaktu(new Date(t.created_at), cfg.zonaWaktu) },
      states: states('/pendaftaran', 'terkirim', [['', 'Kosong'], ['terkirim', 'Berhasil']]),
    });
  });

  // ---- Presensi instruktur (REQ-F03, REQ-N02): kelas BERJALAN yang diampu, satu sesi per halaman. ----
  // Halaman ini disimpan Service Worker agar tetap terbuka tanpa sinyal; isinya hanya nama peserta (REQ-N01).
  r.get('/instruktur/presensi', halamanPeran('INSTRUKTUR'), async (req, res, next) => {
    try {
      const daftarKelas = await presensi.kelasDiampu(pool, req.pengguna.id);
      const kelas = daftarKelas.find((k) => String(k.id) === String(req.query.kelas)) || daftarKelas[0] || null;
      const d = kelas
        ? await presensi.dataSesi(pool, { kelasId: kelas.id, nomorSesi: Number(req.query.sesi), cfg, sekarang: jam() })
        : { sesi: [], aktif: null, peserta: [] };
      res.set('Cache-Control', 'no-store');
      return res.render('pages/presensi', {
        title: 'Presensi', daftarKelas, kelas, ...d, ujiSinyal: !cfg.produksi,
        modules: ['/js/pages/presensi.js'],
      });
    } catch (err) { return next(err); }
  });

  // ---- Nilai uji praktik (REQ-F04) dan kelulusan (REQ-D02) ----
  // Pilih kelas dari ?kelas=, bila tidak ada pakai kelas pertama yang boleh dilihat.
  const muatRekap = async (req) => {
    const daftarKelas = await evaluasi.daftarKelas(pool, req.pengguna);
    const pilih = daftarKelas.find((k) => String(k.id) === String(req.query.kelas)) || daftarKelas[0] || null;
    const r = pilih ? await evaluasi.rekap(pool, pilih.id, { cfg, sekarang: jam() }) : null;
    return { daftarKelas, r };
  };

  // Instruktur mengisi nilai kelas yang diampu.
  r.get('/instruktur/nilai', halamanPeran('INSTRUKTUR'), async (req, res, next) => {
    try {
      const { daftarKelas, r: rekap } = await muatRekap(req);
      res.set('Cache-Control', 'no-store');
      return res.render('pages/nilai', {
        title: 'Nilai praktik', daftarKelas, rekap, tampil: evaluasi.tampil, scripts: ['/js/pages/nilai.js'],
      });
    } catch (err) { return next(err); }
  });

  // Pengurus inti mengesahkan; Instruktur boleh melihat hasil kelas yang diampu (matriks G1 5.3, UC-07 Lihat).
  r.get('/pengurus/kelulusan', halamanPeran('PENGURUS', 'INSTRUKTUR'), async (req, res, next) => {
    try {
      const { daftarKelas, r: rekap } = await muatRekap(req);
      res.set('Cache-Control', 'no-store');
      return res.render('pages/kelulusan', {
        title: 'Kelulusan', daftarKelas, rekap, bolehSahkan: req.pengguna.peran === 'PENGURUS',
        scripts: ['/js/pages/kelulusan.js'],
      });
    } catch (err) { return next(err); }
  });

  // ---- Antrean seleksi (REQ-F02, REQ-D01): Selektor memutuskan; Pengurus inti hanya melihat. ----
  r.get('/selektor/antrean', halamanPeran('SELEKTOR', 'PENGURUS'), async (req, res, next) => {
    try {
      const daftarKelas = await kelasPublik(pool);
      const pilih = daftarKelas.find((k) => String(k.id) === String(req.query.kelas))
        || daftarKelas.find((k) => k.status === 'DIBUKA') || daftarKelas[0] || null;
      const hasil = pilih ? await seleksi.antrean(pool, pilih.id, { cfg, sekarang: jam() }) : null;
      res.set('Cache-Control', 'no-store');
      return res.render('pages/antrean', {
        title: 'Antrean seleksi',
        daftarKelas,
        kelas: hasil ? hasil.kelas : null,
        antrean: hasil ? hasil.antrean : [],
        bolehPutuskan: req.pengguna.peran === 'SELEKTOR',
        ALASAN_TOLAK: seleksi.ALASAN_SARAN,
        scripts: ['/js/pages/antrean.js'],
      });
    } catch (err) { return next(err); }
  });

  // Detail pendaftar. NIK utuh hanya untuk Selektor (REQ-N01); Pengurus inti melihat NIK samaran.
  r.get('/selektor/antrean/:id', halamanPeran('SELEKTOR', 'PENGURUS'), async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const d = Number.isSafeInteger(id) && id > 0
        ? await seleksi.detail(pool, id, { cfg, sekarang: jam(), pelaku: req.pengguna }) : null;
      if (!d) return res.status(404).type('text/plain; charset=utf-8').send('Pendaftaran tidak ditemukan');
      res.set('Cache-Control', 'no-store');
      return res.render('pages/antrean-detail', {
        title: 'Detail pendaftar',
        d,
        bolehPutuskan: req.pengguna.peran === 'SELEKTOR' && d.status_pendaftaran === 'DIAJUKAN',
        ALASAN_TOLAK: seleksi.ALASAN_SARAN,
        scripts: ['/js/pages/antrean.js'],
      });
    } catch (err) { return next(err); }
  });

  // ---- Lupa PIN (REQ-F06, keputusan sementara di luar G1): cari peserta → profil → Ganti PIN ----
  // Hanya Selektor (G1: "pemuda datang ke Selektor"). Profil memakai NIK samaran; pencocokan dengan KTP
  // cukup lewat nama, tanggal lahir, dan 4 angka terakhir NIK, jadi tidak membuka NIK utuh.
  const tampilCari = async (req, res, q) => {
    const temu = await pin.cari(pool, q, { cfg });
    res.set('Cache-Control', 'no-store');
    // Pencarian NIK tidak pernah masuk alamat URL atau dikembalikan ke kolom isian.
    return res.render('pages/peserta-cari', { title: 'Ganti PIN peserta', q: temu.cara === 'nik' ? '' : q, temu });
  };

  r.get('/selektor/peserta', halamanPeran('SELEKTOR'), async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 60) : '';
      if (pin.adalahNik(q)) return res.redirect(303, '/selektor/peserta'); // NIK di URL: buang
      return await tampilCari(req, res, q);
    } catch (err) { return next(err); }
  });

  // Formulir cari dikirim POST agar NIK dari KTP tidak tercatat di riwayat peramban atau log server.
  // Nama dan kode dialihkan ke GET (?q=) supaya tombol Kembali dari profil tetap bekerja.
  r.post('/selektor/peserta', halamanPeran('SELEKTOR'), express.urlencoded({ extended: false, limit: '2kb' }), async (req, res, next) => {
    try {
      const q = req.body && typeof req.body.q === 'string' ? req.body.q.slice(0, 60) : '';
      if (!pin.adalahNik(q)) return res.redirect(303, '/selektor/peserta' + (q.trim() ? '?q=' + encodeURIComponent(q.trim()) : ''));
      return await tampilCari(req, res, q);
    } catch (err) { return next(err); }
  });

  r.get('/selektor/peserta/:id', halamanPeran('SELEKTOR'), async (req, res, next) => {
    try {
      const p = await pin.profil(pool, Number(req.params.id), { cfg });
      if (!p) return res.status(404).type('text/plain; charset=utf-8').send('Peserta tidak ditemukan');
      const kembali = jalurAman(req.query.dari) || '/selektor/peserta';
      res.set('Cache-Control', 'no-store');
      return res.render('pages/peserta-profil', { title: 'Profil peserta', p, kembali, scripts: ['/js/pages/ganti-pin.js'] });
    } catch (err) { return next(err); }
  });

  // ---- Pemuda (REQ-F06, REQ-D06): login kode peserta + PIN, status milik sendiri, unduh surat ----
  r.get('/pemuda/masuk', (req, res) => {
    if (req.peserta) return res.redirect('/pemuda/status');
    res.set('Cache-Control', 'no-store');
    return res.render('pages/pemuda-masuk', { title: 'Cek status pendaftaran', scripts: ['/js/pages/pemuda-masuk.js'] });
  });

  const halamanPemuda = (req, res, next) => (req.peserta ? next() : res.redirect('/pemuda/masuk'));

  r.get('/pemuda/status', halamanPemuda, async (req, res, next) => {
    try {
      const daftar = await pemuda.daftarMilik(pool, req.peserta.id, { cfg, sekarang: jam() });
      res.set('Cache-Control', 'no-store');
      return res.render('pages/status', { title: 'Status saya', saya: req.peserta, daftar, DESA: cfg.desa });
    } catch (err) { return next(err); }
  });

  // PDF hanya untuk pemiliknya (pendaftaran orang lain → 403) dan hanya bila LULUS sudah disahkan.
  r.get('/pemuda/surat/:id', halamanPemuda, async (req, res, next) => {
    try {
      const { pdf, namaBerkas } = await surat.unduh(pool, Number(req.params.id), { pesertaId: req.peserta.id, cfg, sekarang: jam() });
      res.set('Cache-Control', 'private, no-store');
      res.type('application/pdf');
      res.attachment(namaBerkas);
      return res.send(pdf);
    } catch (err) {
      if (err.status === 403 || err.status === 409) {
        res.set('Cache-Control', 'no-store');
        return res.status(err.status).render('pages/terlarang', {
          title: err.status === 403 ? 'Tidak berhak' : 'Surat belum tersedia', pengguna: null,
          pesan: err.message, beranda: '/pemuda/status',
        });
      }
      return next(err);
    }
  });

  return r;
}

module.exports = { halamanRouter };
