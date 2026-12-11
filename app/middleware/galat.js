// Penanganan galat terpusat. Jawaban API berbentuk
// { status: "error", error: { code, message, field?, fields? } }. Isi permintaan (NIK, PIN) tidak pernah dicatat.
const { AppError } = require('../lib/galat');
const { tampilGalat } = require('../lib/halaman-galat');

function apiTidakDitemukan(req, res, next) {
  next(new AppError(404, 'ERR_NOT_FOUND', 'Alamat API tidak ditemukan.'));
}

/** Permintaan API yang mengubah data wajib JSON (juga menahan formulir palsu lintas situs). */
function wajibJson(req, res, next) {
  if (['POST', 'PUT', 'PATCH'].includes(req.method) && !req.is('application/json')) {
    return next(new AppError(415, 'ERR_UNSUPPORTED_MEDIA_TYPE', 'Kirim data dalam format JSON.'));
  }
  return next();
}

function penanganGalat(log = console) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, next) => {
    let e = err;
    if (!(e instanceof AppError)) {
      if (err.type === 'entity.parse.failed') e = new AppError(400, 'ERR_INVALID_JSON', 'Format data tidak valid.');
      else if (err.type === 'entity.too.large') e = new AppError(413, 'ERR_PAYLOAD_TOO_LARGE', 'Data yang dikirim terlalu besar.');
      else {
        log.error(`[galat] ${req.method} ${req.originalUrl.split('?')[0]}: ${err.stack || err.message}`);
        e = new AppError(500, 'ERR_INTERNAL', 'Terjadi kesalahan di server. Coba lagi beberapa saat.');
      }
    }
    if (res.headersSent) return undefined;
    res.status(e.status);
    if (req.originalUrl.startsWith('/api/')) {
      const error = { code: e.kode, message: e.message };
      if (e.field) error.field = e.field;
      if (e.fields) error.fields = e.fields;
      return res.json({ status: 'error', error });
    }
    // Halaman: tampilan M3. Galat 500 memakai teks umum; pesan AppError lain sudah ditulis untuk pengguna.
    return tampilGalat(req, res, e.status, e.status >= 500 ? {} : { pesan: e.message });
  };
}

module.exports = { apiTidakDitemukan, wajibJson, penanganGalat };
