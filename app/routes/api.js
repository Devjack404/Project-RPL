// API JSON v1. Login lewat cookie sesi; tidak ada header Authorization: Bearer (G1 5.5).
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { AppError } = require('../lib/galat');
const { cocokRahasia, cocokTiruan } = require('../lib/keamanan');
const { wajibMasuk, wajibPeran } = require('../middleware/peran');
const { apiTidakDitemukan, wajibJson } = require('../middleware/galat');
const pendaftaran = require('../services/pendaftaran');
const { kelasPublik } = require('../services/kelas');
const seleksi = require('../services/seleksi');
const presensi = require('../services/presensi');
const evaluasi = require('../services/evaluasi');

/**
 * @param {{ pool: import('mariadb').Pool, cfg: object, jam: () => Date }} deps
 */
function apiRouter({ pool, cfg, jam }) {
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
  const gagal = new Map(); // username → [waktu gagal]
  const terkunci = (u, now) => {
    const daftar = (gagal.get(u) || []).filter((t) => now - t < cfg.batasMasuk.jendelaMs);
    gagal.set(u, daftar);
    return daftar.length >= cfg.batasMasuk.maks;
  };

  r.post('/auth/masuk', async (req, res, next) => {
    try {
      const username = typeof req.body.username === 'string' ? req.body.username.trim().toLowerCase() : '';
      const sandi = typeof req.body.sandi === 'string' ? req.body.sandi : '';
      const now = Date.now();
      if (!username || !sandi) throw new AppError(400, 'ERR_VALIDATION', 'Isi nama pengguna dan sandi.');
      if (terkunci(username, now)) {
        throw new AppError(429, 'ERR_LOGIN_LOCKED', 'Terlalu banyak percobaan masuk. Coba lagi 15 menit lagi.');
      }
      const rows = await pool.query(
        'SELECT pengguna_id, nama, peran, password_hash, aktif FROM pengguna WHERE username = ?', [username],
      );
      const akun = rows[0];
      const cocok = akun && akun.aktif ? await cocokRahasia(sandi, akun.password_hash) : await cocokTiruan(sandi);
      if (!cocok) {
        gagal.get(username).push(now);
        throw new AppError(401, 'ERR_INVALID_CREDENTIALS', 'Nama pengguna atau sandi salah.');
      }
      gagal.delete(username);
      // Ganti ID sesi saat login (cegah session fixation).
      await new Promise((ok, no) => req.session.regenerate((e) => (e ? no(e) : ok())));
      req.session.penggunaId = akun.pengguna_id;
      res.json({ status: 'success', data: { nama: akun.nama, peran: akun.peran } });
    } catch (err) { next(err); }
  });

  r.post('/auth/keluar', (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie(cfg.sesi.nama, { httpOnly: true, sameSite: 'strict', secure: cfg.sesi.cookieSecure });
      return res.json({ status: 'success', data: null });
    });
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
  r.put('/evaluasi/:id', wajibPeran('INSTRUKTUR'), async (req, res, next) => {
    try {
      const data = await evaluasi.simpanNilai(pool, Number(req.params.id), req.body, { pelaku: req.pengguna, sekarang: jam() });
      res.json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  // ---- Pengesahan kelulusan satu kelas (REQ-D02, REQ-D05) · Pengurus inti ----
  r.post('/kelas/:id/pengesahan', wajibPeran('PENGURUS'), async (req, res, next) => {
    try {
      const data = await evaluasi.sahkan(pool, Number(req.params.id), req.body, { pelaku: req.pengguna, sekarang: jam(), cfg });
      res.json({ status: 'success', data });
    } catch (err) { next(err); }
  });

  r.use(apiTidakDitemukan);
  return r;
}

module.exports = { apiRouter };
