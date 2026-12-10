// Data contoh (G1 REQ-F11: kelas boleh diisi sebagai data contoh untuk prototipe).
// Akun staf satu per peran (+ Selektor kedua untuk uji kuota bersamaan), dua kelas DIBUKA
// masing-masing 10 sesi. Aman dijalankan berulang: data yang sudah ada dilewati.
//   npm run db:isi
// Sandi semua akun contoh = SEED_STAFF_PASSWORD di .env (khusus pengembangan).
const { hashRahasia } = require('../lib/keamanan');

const STAF = [
  { username: 'pengurus', nama: 'Rahmat Hidayat', peran: 'PENGURUS' },
  { username: 'selektor', nama: 'Sri Wahyuni', peran: 'SELEKTOR' },
  { username: 'selektor2', nama: 'Andi Firmansyah', peran: 'SELEKTOR' },
  { username: 'instruktur', nama: 'Yuliani Kartika', peran: 'INSTRUKTUR' },
  { username: 'instruktur2', nama: 'Bambang Sutrisno', peran: 'INSTRUKTUR' },
];

// Jadwal dalam WIB; disimpan UTC (WIB = UTC+7). 4 JP × 45 menit = 08.00–11.00 WIB.
const KELAS = [
  {
    nama: 'Menjahit Dasar', jenis: 'Tata busana', mulai: '2027-01-05', selesai: '2027-02-16', kuota: 30,
    instruktur: 'instruktur', status: 'DIBUKA',
    sesi: ['2027-01-05', '2027-01-07', '2027-01-12', '2027-01-14', '2027-01-19',
      '2027-01-21', '2027-01-26', '2027-01-28', '2027-02-02', '2027-02-04'],
  },
  {
    nama: 'Servis Ponsel', jenis: 'Elektronika', mulai: '2027-01-12', selesai: '2027-02-23', kuota: 20,
    instruktur: 'instruktur2', status: 'DIBUKA',
    sesi: ['2027-01-12', '2027-01-14', '2027-01-19', '2027-01-21', '2027-01-26',
      '2027-01-28', '2027-02-02', '2027-02-04', '2027-02-09', '2027-02-11'],
  },
];

const JAM_MULAI_UTC = '01:00:00'; // 08.00 WIB
const JAM_SELESAI_UTC = '04:00:00'; // 11.00 WIB

async function isiContoh(pool, { sandi, log = () => {} }) {
  if (!sandi || sandi.length < 8) throw new Error('SEED_STAFF_PASSWORD minimal 8 karakter.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const idStaf = {};
    for (const s of STAF) {
      const ada = await conn.query('SELECT pengguna_id FROM pengguna WHERE username = ?', [s.username]);
      if (ada.length) { idStaf[s.username] = ada[0].pengguna_id; continue; }
      const r = await conn.query(
        'INSERT INTO pengguna (nama, username, password_hash, peran, aktif, dibuat_pada) VALUES (?, ?, ?, ?, TRUE, UTC_TIMESTAMP())',
        [s.nama, s.username, await hashRahasia(sandi), s.peran],
      );
      idStaf[s.username] = r.insertId;
      log(`akun ${s.username} (${s.peran})`);
    }
    for (const k of KELAS) {
      const ada = await conn.query('SELECT kelas_id FROM kelas_pelatihan WHERE nama_kelas = ?', [k.nama]);
      if (ada.length) continue;
      const r = await conn.query(
        `INSERT INTO kelas_pelatihan (nama_kelas, jenis_keterampilan, tanggal_mulai, tanggal_selesai, kuota_maks,
           instruktur_id, status_kelas, dibuat_pada) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
        [k.nama, k.jenis, k.mulai, k.selesai, k.kuota, idStaf[k.instruktur], k.status],
      );
      for (let i = 0; i < k.sesi.length; i += 1) {
        await conn.query(
          `INSERT INTO sesi_pelatihan (kelas_id, nomor_sesi, waktu_mulai, waktu_selesai, durasi_jp)
           VALUES (?, ?, ?, ?, 4)`,
          [r.insertId, i + 1, `${k.sesi[i]} ${JAM_MULAI_UTC}`, `${k.sesi[i]} ${JAM_SELESAI_UTC}`],
        );
      }
      log(`kelas ${k.nama} + 10 sesi`);
    }
    await conn.commit();
    return idStaf;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { isiContoh, STAF, KELAS };

if (require.main === module) {
  const { config } = require('../config');
  const { buatPool } = require('./pool');
  if (config.produksi) { console.error('Data contoh tidak boleh diisi di produksi.'); process.exit(1); }
  const pool = buatPool(config.dbMigrasi);
  isiContoh(pool, { sandi: process.env.SEED_STAFF_PASSWORD, log: (s) => console.log(s) })
    .then(() => console.log('data contoh selesai'))
    .catch((err) => { console.error('gagal mengisi data contoh:', err.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
