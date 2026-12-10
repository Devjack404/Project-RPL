// Kolam koneksi MariaDB. Hanya lapisan aplikasi (server) yang menyentuh basis data.
const mariadb = require('mariadb');

/** @param {{ socketPath?, host?, port?, user, password, database? }} opsi */
function buatPool(opsi, tambahan = {}) {
  return mariadb.createPool({
    ...opsi,
    connectionLimit: 10,
    initSql: "SET time_zone = '+00:00'", // semua DATETIME disimpan dan dibaca sebagai UTC
    dateStrings: true, // DATE tetap 'YYYY-MM-DD', tanpa geser zona
    bigIntAsNumber: true,
    insertIdAsNumber: true,
    decimalAsNumber: false,
    logParam: false, // jangan pernah tulis parameter (NIK, PIN) di pesan galat
    ...tambahan,
  });
}

/** Jalankan fn di dalam transaksi; commit bila sukses, rollback bila galat. */
async function transaksi(pool, fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const hasil = await fn(conn);
    await conn.commit();
    return hasil;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Date → "2026-10-28 13:45:00.000" (UTC). Selalu kirim waktu sebagai teks ini: konektor mariadb
 * mengubah objek Date memakai zona waktu mesin, bukan UTC.
 */
function keSql(date) {
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

/** "2026-10-28 13:45:00.000" (UTC dari MariaDB) → Date. */
function keDate(teks) {
  return new Date(String(teks).replace(' ', 'T') + 'Z');
}

module.exports = { buatPool, transaksi, keSql, keDate };
