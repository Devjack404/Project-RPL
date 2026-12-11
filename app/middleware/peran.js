// Pemeriksaan login dan peran di setiap permintaan (G1 5.3, 5.4).
const { AppError } = require('../lib/galat');

/**
 * Muat akun staf dari basis data pada setiap permintaan yang membawa sesi staf,
 * agar akun yang dinonaktifkan atau diganti perannya langsung berlaku.
 */
function muatPengguna(pool) {
  return async (req, res, next) => {
    req.pengguna = null;
    const id = req.session && req.session.penggunaId;
    if (!id) return next();
    try {
      const rows = await pool.query('SELECT pengguna_id, nama, username, peran, aktif FROM pengguna WHERE pengguna_id = ?', [id]);
      if (rows.length && rows[0].aktif) {
        const p = rows[0];
        req.pengguna = { id: p.pengguna_id, nama: p.nama, username: p.username, peran: p.peran };
      } else {
        delete req.session.penggunaId;
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function wajibMasuk(req, res, next) {
  if (req.pengguna) return next();
  return next(new AppError(401, 'ERR_UNAUTHORIZED_SESSION', 'Sesi login habis. Silakan masuk lagi.'));
}

/** wajibPeran('SELEKTOR') atau wajibPeran('PENGURUS', 'INSTRUKTUR'). */
function wajibPeran(...peran) {
  return [wajibMasuk, (req, res, next) => {
    if (peran.includes(req.pengguna.peran)) return next();
    return next(new AppError(403, 'ERR_FORBIDDEN_ROLE', 'Akun Anda tidak berhak melakukan tindakan ini.'));
  }];
}

// Halaman awal tiap peran sesudah login.
const BERANDA = { SELEKTOR: '/selektor/antrean', PENGURUS: '/selektor/antrean', INSTRUKTUR: '/instruktur/presensi' };
const berandaPeran = (peran) => BERANDA[peran] || '/pendaftaran';

const NAMA_PERAN = { SELEKTOR: 'Selektor', INSTRUKTUR: 'Instruktur', PENGURUS: 'Pengurus inti' };

/** Alamat tujuan sesudah login: hanya jalur di situs ini (cegah open redirect ke situs lain). */
function jalurAman(ke) {
  return typeof ke === 'string' && ke.length <= 200 && /^\/(?![/\\])/.test(ke) ? ke : null;
}

/**
 * Penjaga halaman EJS: belum login → ke /masuk (lalu kembali ke halaman ini); peran lain → 403.
 * Untuk API pakai wajibPeran (jawaban JSON).
 */
function halamanPeran(...peran) {
  return (req, res, next) => {
    if (!req.pengguna) return res.redirect('/masuk?ke=' + encodeURIComponent(req.originalUrl));
    if (peran.includes(req.pengguna.peran)) return next();
    return res.status(403).render('pages/terlarang', {
      title: 'Tidak berhak', pengguna: req.pengguna, beranda: berandaPeran(req.pengguna.peran),
    });
  };
}

module.exports = { muatPengguna, wajibMasuk, wajibPeran, halamanPeran, berandaPeran, jalurAman, NAMA_PERAN };
