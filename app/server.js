// DayaMuda · titik masuk server. Konfigurasi dari .env (lihat .env.example).
const { config, pastikanRahasia } = require('./config');
const { buatPool } = require('./db/pool');
const { buatApp } = require('./app');

try {
  pastikanRahasia(config);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const pool = buatPool(config.db);
const app = buatApp({ pool, cfg: config });

const server = app.listen(config.port, () => console.log(`DayaMuda: http://localhost:${config.port}`));

// Cek basis data sekali saat mulai, agar galat penyiapan langsung terlihat.
pool.query('SELECT 1').catch((err) => {
  console.error(`Basis data belum terjangkau (${err.code || err.message}). Lihat README bagian "Basis data".`);
});

// Bersihkan sesi kedaluwarsa tiap jam.
const pembersih = setInterval(() => app.locals.sesiStore.bersihkan().catch(() => {}), 60 * 60 * 1000);
pembersih.unref();

function berhenti() {
  server.close(() => pool.end().finally(() => process.exit(0)));
}
process.on('SIGINT', berhenti);
process.on('SIGTERM', berhenti);
