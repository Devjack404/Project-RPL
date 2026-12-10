// Versi berkas statis untuk "cache busting": /css/app.css → /css/app.css?v=<sidik>.
// Sidik berasal dari waktu ubah + ukuran berkas, jadi CSS/JS yang baru dibangun langsung dipakai browser
// (dan Service Worker) tanpa harus menghapus cache. Berkas yang tidak ada di public/ dikembalikan apa adanya.
const fs = require('node:fs');
const path = require('node:path');

const PUBLIK = path.join(__dirname, '..', 'public');

function aset(url) {
  try {
    const st = fs.statSync(path.join(PUBLIK, url));
    return `${url}?v=${Math.trunc(st.mtimeMs).toString(36)}${st.size.toString(36)}`;
  } catch {
    return url;
  }
}

module.exports = { aset };
