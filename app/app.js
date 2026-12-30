// DayaMuda · rakitan aplikasi Express 5 (dipisah dari server.js agar bisa diuji).
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const { icon, iconSprite, iconUse } = require('./lib/icons');
const { status } = require('./lib/labels');
const { formatTanggal } = require('./lib/waktu');
const { navUtama } = require('./lib/navigasi');
const { aset } = require('./lib/aset');
const { buatSesi } = require('./middleware/sesi');
const { muatPengguna, NAMA_PERAN } = require('./middleware/peran');
const { muatPeserta } = require('./services/pemuda');
const { penanganGalat } = require('./middleware/galat');
const { tampilGalat } = require('./lib/halaman-galat');
const { apiRouter } = require('./routes/api');
const { halamanRouter } = require('./routes/halaman');

/**
 * @param {{ pool: import('mariadb').Pool, cfg: object, jam?: () => Date, log?: Console }} deps
 *   jam: sumber waktu server (bisa diganti di pengujian, misalnya TC-004).
 */
function buatApp({ pool, cfg, jam = () => new Date(), log = console }) {
  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.set('trust proxy', cfg.trustProxy);
  app.disable('x-powered-by');

  // Helper yang tersedia di semua view.
  app.locals.icon = icon;
  app.locals.iconSprite = iconSprite;
  app.locals.iconUse = iconUse;
  app.locals.status = status;
  app.locals.NAMA_PERAN = NAMA_PERAN;
  app.locals.navUtama = navUtama;
  Object.assign(app.locals, require('./lib/kelas'));
  app.locals.aset = aset;
  app.locals.formatTanggal = formatTanggal;
  app.locals.angka = (n, digit = 2) =>
    Number(n).toLocaleString('id-ID', { minimumFractionDigits: digit, maximumFractionDigits: digit });

  // Header keamanan. Alpine.js (build standar) butuh 'unsafe-eval'; atribut style dipakai di beberapa partial.
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-eval'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: cfg.produksi ? [] : null,
      },
    },
    strictTransportSecurity: cfg.produksi,
  }));

  // Kompresi teks (HTML, CSS, JS) untuk jaringan lambat (REQ-N04).
  app.use(compression());
  app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
  app.get('/vendor/idb.js', (req, res) => {
    res.set('Cache-Control', 'public, max-age=86400');
    res.type('text/javascript').sendFile(require.resolve('idb/build/index.js'), { dotfiles: 'allow' });
  });
  // Service Worker presensi offline (REQ-N02). Dilayani dari akar agar cakupannya seluruh situs.
  app.get('/sw.js', (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(__dirname, 'public', 'js', 'sw.js'));
  });
  app.get('/vendor/alpine.js', (req, res) => {
    res.set('Cache-Control', 'public, max-age=86400');
    // dotfiles: 'allow' karena pnpm menaruh paket di node_modules/.pnpm/; jalurnya tetap, bukan dari pengguna.
    res.sendFile(require.resolve('alpinejs/dist/cdn.min.js'), { dotfiles: 'allow' });
  });

  const sesi = buatSesi(pool, cfg);
  app.locals.sesiStore = sesi.store;
  app.use(sesi.middleware);
  app.use(muatPengguna(pool));
  app.use(muatPeserta(pool));
  app.use((req, res, next) => {
    res.locals.pengguna = req.pengguna;
    res.locals.peserta = req.peserta;
    // Identitas untuk menu akun (top app bar & navigation rail), satu sumber untuk semua peran.
    res.locals.akun = req.pengguna
      ? { nama: req.pengguna.nama, peran: NAMA_PERAN[req.pengguna.peran] || req.pengguna.peran, keterangan: req.pengguna.username }
      : req.peserta ? { nama: req.peserta.nama, peran: 'Pemuda', keterangan: req.peserta.kode } : null;
    next();
  });

  app.use('/api/v1', apiRouter({ pool, cfg, jam, log }));
  app.use(halamanRouter({ pool, cfg, jam }));

  // Semua alamat halaman yang tidak dikenal (termasuk alamat lama seperti /komponen) → halaman 404 M3.
  app.use((req, res) => tampilGalat(req, res, 404));
  app.use(penanganGalat(log));
  return app;
}

module.exports = { buatApp };
