// Sesi login di cookie (G1 5.4): HttpOnly, SameSite=Strict, Secure di produksi.
// Isi sesi disimpan di MariaDB (tabel sesi_login), bukan di cookie.
const session = require('express-session');
const { keSql } = require('../db/pool');

class MariaStore extends session.Store {
  constructor(pool) {
    super();
    this.pool = pool;
  }

  get(sid, cb) {
    this.pool.query('SELECT data FROM sesi_login WHERE sid = ? AND kedaluwarsa > UTC_TIMESTAMP()', [sid])
      .then((rows) => cb(null, rows.length ? JSON.parse(rows[0].data) : null))
      .catch(cb);
  }

  set(sid, sess, cb) {
    const habis = sess.cookie && sess.cookie.expires ? new Date(sess.cookie.expires) : new Date(Date.now() + 86400000);
    this.pool.query(
      'INSERT INTO sesi_login (sid, data, kedaluwarsa) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data), kedaluwarsa = VALUES(kedaluwarsa)',
      [sid, JSON.stringify(sess), keSql(habis)],
    ).then(() => cb && cb()).catch((e) => cb && cb(e));
  }

  touch(sid, sess, cb) {
    const habis = sess.cookie && sess.cookie.expires ? new Date(sess.cookie.expires) : new Date(Date.now() + 86400000);
    this.pool.query('UPDATE sesi_login SET kedaluwarsa = ? WHERE sid = ?', [keSql(habis), sid])
      .then(() => cb && cb()).catch((e) => cb && cb(e));
  }

  destroy(sid, cb) {
    this.pool.query('DELETE FROM sesi_login WHERE sid = ?', [sid]).then(() => cb && cb()).catch((e) => cb && cb(e));
  }

  /** Hapus sesi kedaluwarsa (dipanggil berkala oleh server). */
  bersihkan() {
    return this.pool.query('DELETE FROM sesi_login WHERE kedaluwarsa <= UTC_TIMESTAMP()');
  }
}

function buatSesi(pool, cfg) {
  const store = new MariaStore(pool);
  const middleware = session({
    name: cfg.sesi.nama,
    secret: cfg.sesi.rahasia,
    store,
    resave: false,
    saveUninitialized: false, // cookie baru dibuat bila sesi diisi (login atau tanda terima)
    rolling: true,
    cookie: { httpOnly: true, sameSite: 'strict', secure: cfg.sesi.cookieSecure, maxAge: cfg.sesi.umurMs },
  });
  return { middleware, store };
}

module.exports = { buatSesi, MariaStore };
