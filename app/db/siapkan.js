// Mencetak SQL penyiapan awal (sekali saja, dijalankan oleh root MariaDB):
// membuat basis data, akun migrasi, dan akun aplikasi dengan sandi dari .env.
//   npm run -s db:siapkan | sudo mariadb
// Akun aplikasi belum diberi hak apa pun di sini; hak per tabel diberikan oleh npm run db:migrasi.
const { config } = require('../config');

const str = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const id = (s) => '`' + String(s).replace(/`/g, '``') + '`';
const pola = (s) => id(String(s).replace(/[_%]/g, (c) => '\\' + c));

const host = config.dbAppHost;
const db = config.db.database;
const dbUji = config.dbNamaUji;
const mig = config.dbMigrasi;
const app = config.db;

if (!mig.password || !app.password) {
  console.error('DB_MIGRASI_PASSWORD dan DB_PASSWORD harus diisi di .env dulu (npm run env).');
  process.exit(1);
}

process.stdout.write(`-- DayaMuda · penyiapan basis data (dibuat oleh db/siapkan.js)
CREATE DATABASE IF NOT EXISTS ${id(db)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS ${str(mig.user)}@${str(host)} IDENTIFIED BY ${str(mig.password)};
ALTER USER ${str(mig.user)}@${str(host)} IDENTIFIED BY ${str(mig.password)};
GRANT ALL PRIVILEGES ON ${pola(db)}.* TO ${str(mig.user)}@${str(host)} WITH GRANT OPTION;
GRANT ALL PRIVILEGES ON ${pola(dbUji)}.* TO ${str(mig.user)}@${str(host)} WITH GRANT OPTION;
CREATE USER IF NOT EXISTS ${str(app.user)}@${str(host)} IDENTIFIED BY ${str(app.password)};
ALTER USER ${str(app.user)}@${str(host)} IDENTIFIED BY ${str(app.password)};
FLUSH PRIVILEGES;
`);
