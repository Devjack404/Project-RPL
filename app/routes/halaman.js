// Halaman EJS. Semua halaman tersambung ke basis data.
const express = require('express');
const { kelasPublik } = require('../services/kelas');
const seleksi = require('../services/seleksi');
const presensi = require('../services/presensi');
const evaluasi = require('../services/evaluasi');
const pemuda = require('../services/pemuda');
const surat = require('../services/surat');
const pin = require('../services/pin');
const audit = require('../services/audit');
const kelolaKelas = require('../services/kelola-kelas');
const laporan = require('../services/laporan');
const { SINGKATAN_ZONA } = require('../lib/waktu');
const { formatWaktu } = require('../lib/waktu');
const { halamanPeran, berandaPeran, jalurAman } = require('../middleware/peran');
const { tampilGalat } = require('../lib/halaman-galat');
const { JUMLAH_SESI, MIN_HADIR } = require('../lib/kelulusan');

/** Kartu kelas di beranda; sisanya lewat tautan "Lihat semua kelas" ke /kelas. */
const BERANDA_MAKS_KELAS = 3;

function halamanRouter({ pool, cfg, jam }) {
  const r = express.Router();

  // ---- Login staf (UC-01). Formulir mengirim JSON ke POST /api/v1/auth/masuk-staf. ----
  r.get('/staf/masuk', (req, res) => {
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
      return res.redirect(303, pemudaKeluar ? '/pemuda/masuk' : '/staf/masuk');
    });
  });

  // Beranda: staf ke halaman awal perannya, Pemuda yang sudah masuk ke statusnya.
  // Tamu melihat halaman perkenalan: program, cara ikut, kelas yang sedang DIBUKA (matriks G1 5.3 Pemuda
  // "Lihat (kelas dibuka)"), dan profil penyelenggara dari config/desa.js (REQ-F09, pengaturan server).
  // (Halaman peta "Prototipe DayaMuda" dan katalog /komponen dihapus 12 Des 2026 atas keputusan Deveror.)
  r.get('/', async (req, res, next) => {
    if (req.pengguna) return res.redirect(berandaPeran(req.pengguna.peran));
    if (req.peserta) return res.redirect('/pemuda/status');
    try {
      const semua = await kelasPublik(pool);
      const dibuka = semua.filter((k) => k.status === 'DIBUKA');
      return res.render('pages/beranda', {
        title: 'Beranda', scripts: ['/js/pages/beranda.js'], tanpaAlpine: true, DESA: cfg.desa, KELAS: dibuka.slice(0, BERANDA_MAKS_KELAS), jumlahDibuka: dibuka.length,
        jumlahPenuh: semua.length - dibuka.length, JUMLAH_SESI, MIN_HADIR,
      });
    } catch (err) { return next(err); }
  });

  // ---- Daftar kelas dibuka (matriks G1 5.3: Pemuda "Lihat (kelas dibuka)") ----
  // Publik: kartu kelas DIBUKA dan KUOTA_PENUH. "Daftar sekarang" membuka formulir pendaftaran dengan kelas terpilih (?kelas=).
  r.get('/kelas', async (req, res, next) => {
    try {
      // Kelas yang masih menerima pendaftar di depan; kelas penuh tetap tampil di belakang.
      const KELAS = (await kelasPublik(pool)).sort((a, b) => (a.status === 'DIBUKA' ? 0 : 1) - (b.status === 'DIBUKA' ? 0 : 1));
      return res.render('pages/kelas', { title: 'Pilih kelas', scripts: ['/js/pages/beranda.js'], KELAS, DESA: cfg.desa });
    } catch (err) { return next(err); }
  });

  // ---- Pendaftaran pemuda (publik) ----
  r.get('/pendaftaran', async (req, res, next) => {
    try {
      const KELAS = await kelasPublik(pool);
      // ?kelas= dari dashboard pilih kelas: dipakai hanya bila kelas itu DIBUKA; selain itu kelas DIBUKA pertama.
      const pertamaDibuka = KELAS.find((k) => k.status === 'DIBUKA' && String(k.id) === String(req.query.kelas))
        || KELAS.find((k) => k.status === 'DIBUKA');
      // Satu formulir nyata (strip "keadaan contoh" dihapus 12 Des 2026): semua galat dan peringatan muncul
      // dari pemeriksaan di browser dan jawaban POST /api/v1/pendaftaran, bukan dari ?contoh=.
      const form = { kelas: pertamaDibuka ? String(pertamaDibuka.id) : '', nama: '', nik: '', tanggal_lahir: '', jk: '', dusun: '', wa: '', persetujuan: false };

      return res.render('pages/pendaftaran', {
        title: 'Daftar pelatihan', form, errors: {}, alert: null, contoh: '', KELAS, DESA: cfg.desa, terima: null,
        scripts: ['/js/pages/pendaftaran.js'],
      });
    } catch (err) { return next(err); }
  });

  // Tanda terima: diambil dari sesi agar kode peserta tidak lewat alamat URL.
  r.get('/pendaftaran/terkirim', (req, res) => {
    const t = req.session && req.session.tandaTerima;
    if (!t) return res.redirect('/pendaftaran');
    res.set('Cache-Control', 'no-store');
    return res.render('pages/pendaftaran', {
      title: 'Pendaftaran terkirim', contoh: 'terkirim', form: {}, errors: {}, alert: null, KELAS: [], DESA: cfg.desa,
      terima: { ...t, waktu: formatWaktu(new Date(t.created_at), cfg.zonaWaktu) },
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

  // ---- Jejak audit (REQ-D05, T24): hanya Pengurus inti (matriks akses G1 5.3). Hanya baca. ----
  r.get('/pengurus/audit', halamanPeran('PENGURUS'), async (req, res, next) => {
    try {
      const a = await audit.daftar(pool, req.query, { cfg });
      res.set('Cache-Control', 'no-store');
      return res.render('pages/audit', { title: 'Jejak audit', a });
    } catch (err) { return next(err); }
  });

  // ---- Surat (REQ-D06, UC-08): Pengurus inti melihat dan menerbitkan (matriks G1 5.3 + G2 6.7 no. 6). ----
  // Daftar peserta LULUS yang sudah sah; yang belum punya surat mendapat tombol Terbitkan surat (POST /api/v1/surat).
  r.get('/pengurus/surat', halamanPeran('PENGURUS'), async (req, res, next) => {
    try {
      const kelasId = Number(req.query.kelas);
      const d = await surat.daftar(pool, { kelasId: Number.isSafeInteger(kelasId) && kelasId > 0 ? kelasId : null, cfg });
      res.set('Cache-Control', 'no-store');
      return res.render('pages/surat', { title: 'Surat', d, scripts: ['/js/pages/kelulusan.js'] });
    } catch (err) { return next(err); }
  });

  // ---- Laporan ringkas kegiatan (REQ-F07, UC-09, P-4): hanya Pengurus inti; tanpa NIK. ----
  r.get('/pengurus/laporan', halamanPeran('PENGURUS'), async (req, res, next) => {
    try {
      const daftarKelas = await laporan.daftarKelas(pool);
      const pilih = daftarKelas.find((k) => String(k.id) === String(req.query.kelas)) || daftarKelas[0] || null;
      const lap = pilih ? await laporan.rekapKelas(pool, pilih.id, { cfg, sekarang: jam() }) : null;
      res.set('Cache-Control', 'no-store');
      return res.render('pages/laporan', { title: 'Laporan', daftarKelas, lap, DESA: cfg.desa });
    } catch (err) { return next(err); }
  });

  // ---- Kelola kelas dan jadwal (REQ-F11, UC-04): hanya Pengurus inti (matriks akses G1 5.3). ----
  // Formulir mengirim JSON ke /api/v1/kelas; status kelas mengikuti state machine KelasPelatihan G2.
  r.get('/pengurus/kelas', halamanPeran('PENGURUS'), async (req, res, next) => {
    try {
      const d = await kelolaKelas.daftar(pool, { status: req.query.status });
      res.set('Cache-Control', 'no-store');
      return res.render('pages/kelola-kelas', { title: 'Kelola kelas', d });
    } catch (err) { return next(err); }
  });

  const tampilForm = async (res, k) => {
    res.set('Cache-Control', 'no-store');
    return res.render('pages/kelola-kelas-form', {
      title: k ? k.form.nama_kelas : 'Kelas baru', k, form: k ? k.form : kelolaKelas.formKosong(),
      instruktur: await kelolaKelas.daftarInstruktur(pool), zona: SINGKATAN_ZONA[cfg.zonaWaktu] || cfg.zonaWaktu,
      scripts: ['/js/pages/kelola-kelas.js'],
    });
  };

  r.get('/pengurus/kelas/baru', halamanPeran('PENGURUS'), async (req, res, next) => {
    try { return await tampilForm(res, null); } catch (err) { return next(err); }
  });

  r.get('/pengurus/kelas/:id', halamanPeran('PENGURUS'), async (req, res, next) => {
    try {
      const k = await kelolaKelas.detail(pool, Number(req.params.id), { cfg, sekarang: jam() });
      if (!k) return tampilGalat(req, res, 404, { judul: 'Kelas tidak ditemukan', pesan: 'Kelas ini tidak ada. Kembali ke daftar kelas.', kembali: { href: '/pengurus/kelas', label: 'Daftar kelas' } });
      return await tampilForm(res, k);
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
      if (!d) return tampilGalat(req, res, 404, { judul: 'Pendaftaran tidak ditemukan', pesan: 'Data pendaftaran ini tidak ada. Kembali ke antrean untuk memilih pendaftar lain.' });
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
      if (!p) return tampilGalat(req, res, 404, { judul: 'Peserta tidak ditemukan', pesan: 'Data peserta ini tidak ada. Cari lagi dengan nama atau kode peserta.', kembali: { href: '/selektor/peserta', label: 'Cari peserta' } });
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
      return res.render('pages/status', { title: 'Status saya', saya: req.peserta, daftar, DESA: cfg.desa, scripts: ['/js/pages/status.js'] });
    } catch (err) { return next(err); }
  });

  // PDF hanya untuk pemiliknya (pendaftaran orang lain → 403) dan hanya bila LULUS sudah disahkan.
  r.get('/pemuda/surat/:id', halamanPemuda, async (req, res, next) => {
    try {
      const { pdf, namaBerkas } = await surat.suratPendaftaran(pool, Number(req.params.id), { pesertaId: req.peserta.id, cfg });
      res.set('Cache-Control', 'private, no-store');
      res.type('application/pdf');
      res.attachment(namaBerkas);
      return res.send(pdf);
    } catch (err) {
      if (err.status === 403 || err.status === 409) {
        // 403 dipakai juga untuk nomor yang tidak ada, jadi halaman ini tidak membocorkan apakah data ada.
        return tampilGalat(req, res, err.status, err.status === 403 ? {}
          : err.kode === 'ERR_LETTER_REVOKED' ? { ikon: 'block', judul: 'Surat dibatalkan', pesan: err.message }
            : { ikon: 'schedule', judul: 'Surat belum tersedia', pesan: err.message });
      }
      return next(err);
    }
  });

  return r;
}

module.exports = { halamanRouter };
