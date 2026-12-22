// API JSON v1. Login lewat cookie sesi; tidak ada header Authorization: Bearer (G1 5.5).
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { AppError } = require('../lib/galat');
const { cocokRahasia, cocokTiruan } = require('../lib/keamanan');
const { wajibMasuk, wajibPeran } = require('../middleware/peran');
const { apiTidakDitemukan, wajibJson } = require('../middleware/galat');
const pendaftaran = require('../services/pendaftaran');
const { kelasPublik } = require('../services/kelas');
const kelolaKelas = require('../services/kelola-kelas');
const seleksi = require('../services/seleksi');
const presensi = require('../services/presensi');
const evaluasi = require('../services/evaluasi');
const surat = require('../services/surat');
const pemuda = require('../services/pemuda');
const pin = require('../services/pin');
const { BatasGagal } = require('../lib/batas-masuk');

/**
 * @param {{ pool: import('mariadb').Pool, cfg: object, jam: () => Date }} deps
 */
function apiRouter({ pool, cfg, jam, log = console }) {
  const r = express.Router();
  // Isi JSON kecil (10 kB); paket presensi boleh lebih besar (sampai 100 presensi).
  const jsonKecil = express.json({ limit: '10kb' });
  const jsonPaket = express.json({ limit: '64kb' });
  r.use((req, res, next) => (req.path === '/presensi/batch-sync' ? jsonPaket : jsonKecil)(req, res, next));
  r.use(wajibJson);
  r.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  // ---- Kesehatan: server hidup dan basis data terjangkau ----
  r.get('/kesehatan', async (req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'success', data: { server: 'ok', basis_data: 'ok', waktu_server: jam().toISOString() } });
    } catch {
      res.status(503).json({ status: 'error', error: { code: 'ERR_DB_UNAVAILABLE', message: 'Basis data tidak terjangkau.' } });
    }
  });

  // ---- Kelas yang bisa dilihat publik ----
  r.get('/kelas', async (req, res, next) => {
    try {
      res.json({ status: 'success', data: await kelasPublik(pool) });
    } catch (err) { next(err); }
  });

  // ---- API 1: POST /api/v1/pendaftaran (REQ-F01) ----
  // Batas pengajuan berhasil per IP (G1: 3 per 10 menit; saat pengembangan 1 menit, lihat config). Selektor dikecualikan (REQ-F05).
  const batasDaftar = rateLimit({
    windowMs: cfg.batasDaftar.jendelaMs,
    limit: cfg.batasDaftar.maks,
    skipFailedRequests: true,
    skip: (req) => !!req.pengguna && req.pengguna.peran === 'SELEKTOR',
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => next(new AppError(429, 'ERR_TOO_MANY_REQUESTS',
      `Ada ${cfg.batasDaftar.maks} pengajuan dari jaringan ini dalam ${cfg.batasDaftar.menit} menit terakhir. Coba lagi sebentar lagi, atau minta bantuan Selektor.`)),
  });

  r.post('/pendaftaran', batasDaftar, async (req, res, next) => {
    try {
      const hasil = await pendaftaran.daftar(pool, req.body, {
        cfg, sekarang: jam(), pelaku: req.pengguna ? { id: req.pengguna.id, peran: req.pengguna.peran } : null,
      });
      // Tanda terima untuk halaman /pendaftaran/terkirim (tanpa NIK).
      req.session.tandaTerima = {
        kode_peserta: hasil.kode_peserta,
        nama: typeof req.body.nama === 'string' ? req.body.nama.replace(/\s+/g, ' ').trim() : '',
        nama_kelas: hasil.nama_kelas,
        created_at: hasil.created_at,
        peringatan: hasil.peringatan,
      };
      res.status(201).json({
        status: 'success',
        data: {
          pendaftaran_id: hasil.pendaftaran_id,
          status_pendaftaran: hasil.status_pendaftaran,
          created_at: hasil.created_at,
          kode_peserta: hasil.kode_peserta,
          peringatan: hasil.peringatan,
        },
      });
    } catch (err) { next(err); }
  });

  // ---- Login staf (UC-01): nama pengguna + sandi; dikunci 5× gagal / 15 menit ----
  const batasStaf = new BatasGagal(cfg.batasMasuk);

  // G2 Gambar 6.3: POST /api/v1/auth/masuk-staf (satu-satunya jalur masuk staf).
  const masukStaf = async (req, res, next) => {
    try {
      const username = typeof req.body.username === 'string' ? req.body.username.trim().toLowerCase() : '';
      const sandi = typeof req.body.sandi === 'string' ? req.body.sandi : '';
      if (!username || !sandi) throw new AppError(400, 'ERR_VALIDATION', 'Isi nama pengguna dan sandi.');
      if (batasStaf.terkunci(username)) {
        throw new AppError(429, 'ERR_LOGIN_LOCKED', 'Terlalu banyak percobaan masuk. Coba lagi 15 menit lagi.');
      }
      const rows = await pool.query(
        'SELECT pengguna_id, nama, peran, password_hash, aktif FROM pengguna WHERE username = ?', [username],
      );
      const akun = rows[0];
      const cocok = akun && akun.aktif ? await cocokRahasia(sandi, akun.password_hash) : await cocokTiruan(sandi);
      if (!cocok) {
        batasStaf.catatGagal(username);
        throw new AppError(401, 'ERR_INVALID_CREDENTIALS', 'Nama pengguna atau sandi salah.');
      }
      batasStaf.berhasil(username);
      // Ganti ID sesi saat login (cegah session fixation). Sesi Pemuda di peramban yang sama ikut berakhir.
      await new Promise((ok, no) => req.session.regenerate((e) => (e ? no(e) : ok())));
      req.session.penggunaId = akun.pengguna_id;
      res.json({ status: 'success', data: { nama: akun.nama, peran: akun.peran } });
    } catch (err) { next(err); }
  };
  r.post('/auth/masuk-staf', masukStaf);

  // ---- Login Pemuda (REQ-F06, UC-01): kode peserta + PIN 6 digit; dikunci 5× PIN salah / 15 menit per kode ----
  // NIK dan tanggal lahir sengaja tidak dipakai untuk login (mudah diketahui orang lain, G1 REQ-F06).
  const batasPemuda = new BatasGagal(cfg.batasMasuk);

  // G2 Gambar 6.3: POST /api/v1/auth/masuk-peserta (satu-satunya jalur masuk Pemuda).
  const masukPeserta = async (req, res, next) => {
    try {
      const kode = pemuda.bacaKode(req.body.kode_peserta);
      const pin = typeof req.body.pin === 'string' ? req.body.pin.trim() : '';
      if (!kode) throw new AppError(400, 'ERR_VALIDATION', 'Kode peserta berbentuk DM- lalu 6 huruf/angka, contoh DM-7K3Q9P.', { field: 'kode_peserta' });
      if (!/^\d{6}$/.test(pin)) throw new AppError(400, 'ERR_VALIDATION', 'PIN berupa 6 angka.', { field: 'pin' });
      if (batasPemuda.terkunci(kode)) {
        throw new AppError(429, 'ERR_LOGIN_LOCKED', 'PIN salah 5 kali. Demi keamanan, coba lagi 15 menit lagi, atau temui Selektor untuk ganti PIN.');
      }
      const p = await pemuda.periksaMasuk(pool, kode, pin);
      if (!p) {
        batasPemuda.catatGagal(kode);
        throw new AppError(401, 'ERR_INVALID_CREDENTIALS', 'Kode peserta atau PIN salah.');
      }
      batasPemuda.berhasil(kode);
      await new Promise((ok, no) => req.session.regenerate((e) => (e ? no(e) : ok())));
      req.session.pesertaId = p.id;
      res.json({ status: 'success', data: { nama: p.nama, kode_peserta: p.kode } });
    } catch (err) { next(err); }
  };
  r.post('/auth/masuk-peserta', masukPeserta);

  // ---- Lupa PIN (REQ-F06, keputusan sementara di luar G1): Pemuda mengetik PIN baru sendiri di perangkat Selektor ----
  // PIN langsung menjadi PIN tetap; kunci login kode itu dibuka; audit GANTI_PIN tanpa PIN.
  r.put('/peserta/:id/pin', wajibPeran('SELEKTOR'), async (req, res, next) => {
    try {
      const data = await pin.gantiPin(pool, Number(req.params.id), req.body, { pelaku: req.pengguna, sekarang: jam() });
      batasPemuda.berhasil(data.kode_peserta);
      res.json({ status: 'success', data: { peserta_id: data.peserta_id, nama: data.nama, kode_peserta: data.kode_peserta,
        diganti_pada: data.diganti_pada, kunci_dibuka: true } });
    } catch (err) { next(err); }
  });

  r.post('/auth/keluar', (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie(cfg.sesi.nama, { httpOnly: true, sameSite: 'strict', secure: cfg.sesi.cookieSecure });
      return res.json({ status: 'success', data: null });
    });
  });

  // ---- Data milik Pemuda yang login (REQ-F06). Tanpa NIK. Pendaftaran orang lain → 403. ----
  r.get('/pemuda/saya', pemuda.wajibPemuda, async (req, res, next) => {
    try {
      const pendaftaran = await pemuda.daftarMilik(pool, req.peserta.id, { cfg, sekarang: jam() });
      res.json({ status: 'success', data: { nama: req.peserta.nama, kode_peserta: req.peserta.kode, pendaftaran } });
    } catch (err) { next(err); }
  });

  r.get('/pemuda/pendaftaran/:id', pemuda.wajibPemuda, async (req, res, next) => {
    try {
      const data = await pemuda.satuMilik(pool, req.peserta.id, Number(req.params.id), { cfg, sekarang: jam() });
      res.json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  // ---- Mengundurkan diri (REQ-F08, UC-10, P-1.3) · Pemuda pemilik pendaftaran ----
  r.post('/pendaftaran/:id/pengunduran-diri', pemuda.wajibPemuda, async (req, res, next) => {
    try {
      const data = await pendaftaran.undurkanDiri(pool, Number(req.params.id), req.body, { pesertaId: req.peserta.id, sekarang: jam() });
      res.json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  r.get('/auth/saya', wajibMasuk, (req, res) => {
    res.json({ status: 'success', data: { nama: req.pengguna.nama, username: req.pengguna.username, peran: req.pengguna.peran } });
  });

  // ---- Antrean seleksi (REQ-F02): Selektor; Pengurus inti boleh melihat (matriks G1 5.3). NIK hanya samaran. ----
  r.get('/seleksi', wajibPeran('SELEKTOR', 'PENGURUS'), async (req, res, next) => {
    try {
      const kelasId = Number(req.query.kelas_id);
      if (!Number.isSafeInteger(kelasId) || kelasId <= 0) {
        throw new AppError(400, 'ERR_VALIDATION', 'Pilih kelas.', { field: 'kelas_id' });
      }
      const hasil = await seleksi.antrean(pool, kelasId, { cfg, sekarang: jam() });
      if (!hasil) throw new AppError(404, 'ERR_NOT_FOUND', 'Kelas tidak ditemukan.');
      res.json({ status: 'success', data: hasil });
    } catch (err) { next(err); }
  });

  // ---- API 2: PATCH /api/v1/seleksi/{pendaftaran_id} (REQ-F02, REQ-D01, REQ-D05) · Selektor ----
  r.patch('/seleksi/:id', wajibPeran('SELEKTOR'), async (req, res, next) => {
    try {
      const data = await seleksi.putuskan(pool, Number(req.params.id), req.body, { pelaku: req.pengguna, sekarang: jam() });
      res.json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  // ---- API 3: POST /api/v1/presensi/batch-sync (REQ-F03, REQ-N01, REQ-N02) · Instruktur kelas itu ----
  r.post('/presensi/batch-sync', wajibPeran('INSTRUKTUR'), async (req, res, next) => {
    try {
      const data = await presensi.sinkron(pool, req.body, { pelaku: req.pengguna, sekarang: jam() });
      res.json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  // ---- Nilai uji praktik (REQ-F04) · Instruktur kelas itu, setelah sesi ke-10 berlangsung ----
  // G2 Gambar 6.3: PUT /api/v1/evaluasi/{pendaftaran_id}/nilai.
  r.put('/evaluasi/:id/nilai', wajibPeran('INSTRUKTUR'), async (req, res, next) => {
    try {
      const data = await evaluasi.simpanNilai(pool, Number(req.params.id), req.body, { pelaku: req.pengguna, sekarang: jam() });
      res.json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  // ---- Pengesahan kelulusan per pendaftaran (REQ-D02 P-3.4, REQ-D05, G2 Gambar 6.7) · Pengurus inti ----
  r.post('/evaluasi/:id/pengesahan', wajibPeran('PENGURUS'), async (req, res, next) => {
    try {
      const data = await evaluasi.sahkan(pool, Number(req.params.id), { pelaku: req.pengguna, sekarang: jam() });
      res.json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  // ---- Terbitkan surat (REQ-D06 P-4, G2 Gambar 6.7 "opt LULUS", 6.7 no. 6) · Pengurus inti ----
  r.post('/surat', wajibPeran('PENGURUS'), async (req, res, next) => {
    try {
      const data = await surat.terbitkan(pool, req.body, { pelaku: req.pengguna, sekarang: jam(), cfg, log });
      res.status(201).json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  // ---- Batalkan surat (G2 Gambar 6.1 SuratHasil.batalkan(pengurus, alasan)) · Pengurus inti ----
  r.post('/surat/:id/pembatalan', wajibPeran('PENGURUS'), async (req, res, next) => {
    try {
      const data = await surat.batalkan(pool, Number(req.params.id), req.body, { pelaku: req.pengguna, sekarang: jam() });
      res.json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  // ---- PDF surat (G2 Gambar 6.3: GET /api/v1/surat/{surat_id}/pdf) · Pemuda pemilik; Pengurus inti boleh melihat
  // (matriks G1 5.3, UC-08 "Lihat"). Staf lain → 403; tanpa login → 401.
  r.get('/surat/:id/pdf', async (req, res, next) => {
    try {
      const staf = Boolean(req.pengguna);
      if (staf && req.pengguna.peran !== 'PENGURUS') throw new AppError(403, 'ERR_FORBIDDEN_ROLE', 'Akun Anda tidak berhak melakukan tindakan ini.');
      if (!staf && !req.peserta) throw new AppError(401, 'ERR_UNAUTHORIZED_SESSION', 'Sesi habis. Masuk lagi.');
      const { pdf, namaBerkas } = await surat.bukaPdf(pool, Number(req.params.id), { pesertaId: staf ? null : req.peserta.id, staf, cfg });
      res.set('Cache-Control', 'private, no-store');
      res.type('application/pdf');
      if (staf) res.set('Content-Disposition', `inline; filename="${namaBerkas}"`);
      else res.attachment(namaBerkas);
      res.send(pdf);
    } catch (err) { next(err); }
  });

  // ---- Kelola kelas dan jadwal (REQ-F11, UC-04, P-5) · Pengurus inti ----
  // Operasi status mengikuti state machine KelasPelatihan G2: buka(), mulai(), selesaikan().
  r.post('/kelas', wajibPeran('PENGURUS'), async (req, res, next) => {
    try {
      const data = await kelolaKelas.buat(pool, req.body, { pelaku: req.pengguna, sekarang: jam(), cfg });
      res.status(201).json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  r.put('/kelas/:id', wajibPeran('PENGURUS'), async (req, res, next) => {
    try {
      const data = await kelolaKelas.ubah(pool, Number(req.params.id), req.body, { pelaku: req.pengguna, sekarang: jam(), cfg });
      res.json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  r.post('/kelas/:id/:operasi', wajibPeran('PENGURUS'), async (req, res, next) => {
    try {
      const data = await kelolaKelas.ubahStatus(pool, Number(req.params.id), req.params.operasi, { pelaku: req.pengguna, sekarang: jam(), cfg });
      res.json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  r.use(apiTidakDitemukan);
  return r;
}

module.exports = { apiRouter };
