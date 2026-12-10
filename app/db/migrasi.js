// Menjalankan berkas db/migrations/*.sql berurutan (dicatat di tabel skema_migrasi),
// lalu memberi hak akses tabel ke akun aplikasi. Dijalankan dengan akun migrasi, bukan akun aplikasi.
//   npm run db:migrasi
const fs = require('node:fs');
const path = require('node:path');
const mariadb = require('mariadb');

const DIR = path.join(__dirname, 'migrations');

// Hak akun aplikasi per tabel. audit_log sengaja hanya SELECT + INSERT (REQ-D05, G1 5.4).
const HAK_APP = {
  pengguna: 'SELECT, INSERT, UPDATE',
  peserta: 'SELECT, INSERT, UPDATE',
  kelas_pelatihan: 'SELECT, INSERT, UPDATE',
  sesi_pelatihan: 'SELECT, INSERT, UPDATE, DELETE',
  pendaftaran: 'SELECT, INSERT, UPDATE',
  presensi: 'SELECT, INSERT, UPDATE',
  evaluasi_praktik: 'SELECT, INSERT, UPDATE',
  surat_hasil: 'SELECT, INSERT, UPDATE',
  audit_log: 'SELECT, INSERT',
  sesi_login: 'SELECT, INSERT, UPDATE, DELETE',
};

const id = (s) => '`' + String(s).replace(/`/g, '``') + '`';
const str = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

/**
 * @param {object} koneksi opsi koneksi akun migrasi (tanpa database)
 * @param {string} database nama basis data tujuan
 * @param {{ appUser: string, appHost: string, log?: (s: string) => void }} opsi
 */
async function migrasi(koneksi, database, { appUser, appHost, log = () => {} }) {
  const conn = await mariadb.createConnection({ ...koneksi, database, multipleStatements: true, timezone: '+00:00' });
  try {
    await conn.query("SET time_zone = '+00:00'");
    await conn.query(`CREATE TABLE IF NOT EXISTS skema_migrasi (
      nama VARCHAR(100) NOT NULL PRIMARY KEY, dijalankan_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`);
    const sudah = new Set((await conn.query('SELECT nama FROM skema_migrasi')).map((r) => r.nama));
    const berkas = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
    for (const f of berkas) {
      if (sudah.has(f)) continue;
      log(`menjalankan ${f}`);
      await conn.query(fs.readFileSync(path.join(DIR, f), 'utf8'));
      await conn.query('INSERT INTO skema_migrasi (nama) VALUES (?)', [f]);
    }
    const akun = `${str(appUser)}@${str(appHost)}`;
    for (const [tabel, hak] of Object.entries(HAK_APP)) {
      await conn.query(`GRANT ${hak} ON ${id(database)}.${id(tabel)} TO ${akun}`);
    }
    await conn.query(`GRANT SELECT ON ${id(database)}.${id('skema_migrasi')} TO ${akun}`);
    log(`hak akses ${appUser}@${appHost} diperbarui (audit_log: SELECT, INSERT saja)`);
  } finally {
    await conn.end();
  }
}

/** Kosongkan basis data (khusus pengembangan/uji). */
async function ulangDatabase(koneksi, database) {
  const conn = await mariadb.createConnection({ ...koneksi });
  try {
    await conn.query(`DROP DATABASE IF EXISTS ${id(database)}`);
    await conn.query(`CREATE DATABASE ${id(database)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  } finally {
    await conn.end();
  }
}

module.exports = { migrasi, ulangDatabase, HAK_APP };

if (require.main === module) {
  const { config } = require('../config');
  const ulang = process.argv.includes('--ulang');
  (async () => {
    const { database, ...koneksi } = config.dbMigrasi;
    if (ulang) {
      if (config.produksi) throw new Error('--ulang tidak boleh di produksi');
      console.log(`menghapus dan membuat ulang ${database}`);
      await ulangDatabase(koneksi, database);
    }
    await migrasi(koneksi, database, { appUser: config.db.user, appHost: config.dbAppHost, log: (s) => console.log(s) });
    console.log('migrasi selesai');
  })().catch((err) => { console.error('migrasi gagal:', err.message); process.exit(1); });
}
