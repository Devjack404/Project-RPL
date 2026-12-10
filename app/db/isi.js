// Data contoh (G1 REQ-F11: kelas boleh diisi sebagai data contoh untuk prototipe).
// Akun staf satu per peran (+ Selektor kedua untuk uji kuota bersamaan), dua kelas DIBUKA
// masing-masing 10 sesi, dan satu kelas BERJALAN berisi peserta untuk mencoba presensi.
// Aman dijalankan berulang: data yang sudah ada dilewati.
//   npm run db:isi
// Sandi semua akun contoh = SEED_STAFF_PASSWORD di .env (khusus pengembangan). Dijalankan ulang, sandi akun
// yang sudah ada ikut diperbarui, jadi mengganti SEED_STAFF_PASSWORD lalu `npm run db:isi` cukup.
const { hashRahasia, enkripsiNik, hashNik, buatKodePeserta } = require('../lib/keamanan');
const { samarkanNik } = require('../lib/aturan');
const { tanggalDiZona } = require('../lib/waktu');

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

// Kelas ketiga untuk mencoba presensi: BERJALAN, 24 peserta DISETUJUI, sesi 1–6 sudah lewat (relatif hari ini).
// Hanya dibuat bila kunci NIK tersedia (npm run db:isi memakai kunci dari .env).
const PESERTA_BERJALAN = [
  ['Ahmad Fauzi', 'L'], ['Ani Rahmawati', 'P'], ['Bayu Nugroho', 'L'], ['Citra Lestari', 'P'], ['Dewi Anggraini', 'P'],
  ['Eko Saputro', 'L'], ['Fajar Ramadhan', 'L'], ['Fitri Handayani', 'P'], ['Gilang Pratama', 'L'], ['Hana Safitri', 'P'],
  ['Indra Kurniawan', 'L'], ['Intan Permata', 'P'], ['Joko Susilo', 'L'], ['Kartika Sari', 'P'], ['Lina Marlina', 'P'],
  ['Muhammad Rizki', 'L'], ['Nanda Putri', 'P'], ['Oki Setiawan', 'L'], ['Putri Ayu', 'P'], ['Rudi Hartono', 'L'],
  ['Sari Indah', 'P'], ['Tono Wijaya', 'L'], ['Wulan Dari', 'P'], ['Yoga Aditya', 'L'],
];

const tambahHari = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

async function isiKelasBerjalan(conn, idStaf, { kunci, sekarang, log }) {
  const nama = 'Barista Kopi Lokal';
  if ((await conn.query('SELECT 1 FROM kelas_pelatihan WHERE nama_kelas = ?', [nama])).length) return;
  const hariIni = tanggalDiZona(sekarang, 'Asia/Jakarta');
  const mulai = tambahHari(hariIni, -15); // sesi tiap 3 hari: sesi 1–6 sudah dimulai, 7–10 belum
  const tanggalSesi = Array.from({ length: 10 }, (_, i) => tambahHari(mulai, i * 3));
  const r = await conn.query(
    `INSERT INTO kelas_pelatihan (nama_kelas, jenis_keterampilan, tanggal_mulai, tanggal_selesai, kuota_maks,
       instruktur_id, status_kelas, dibuat_pada) VALUES (?, 'Tata boga', ?, ?, 30, ?, 'BERJALAN', UTC_TIMESTAMP())`,
    [nama, tanggalSesi[0], tanggalSesi[9], idStaf.instruktur]);
  const kelasId = r.insertId;
  const sesiId = [];
  for (let i = 0; i < 10; i += 1) {
    const s = await conn.query(
      'INSERT INTO sesi_pelatihan (kelas_id, nomor_sesi, waktu_mulai, waktu_selesai, durasi_jp) VALUES (?, ?, ?, ?, 4)',
      [kelasId, i + 1, `${tanggalSesi[i]} ${JAM_MULAI_UTC}`, `${tanggalSesi[i]} ${JAM_SELESAI_UTC}`]);
    sesiId.push(s.insertId);
  }
  const pinHash = await hashRahasia('604281'); // PIN contoh yang sama untuk semua peserta contoh
  const waktu = `${tambahHari(mulai, -20)} 02:00:00`;
  for (let i = 0; i < PESERTA_BERJALAN.length; i += 1) {
    const [namaP, jk] = PESERTA_BERJALAN[i];
    const lahir = { y: 1998 + (i % 9), m: (i % 12) + 1, d: (i % 27) + 1 };
    const nik = '330212' + String(lahir.d + (jk === 'P' ? 40 : 0)).padStart(2, '0') + String(lahir.m).padStart(2, '0')
      + String(lahir.y % 100).padStart(2, '0') + String(9001 + i);
    const tglLahir = `${lahir.y}-${String(lahir.m).padStart(2, '0')}-${String(lahir.d).padStart(2, '0')}`;
    const p = await conn.query(
      `INSERT INTO peserta (kode_peserta, pin_hash, nama, nik_enkripsi, nik_hash, nik_samaran, jenis_kelamin, tanggal_lahir,
         dusun_rw, no_wa, persetujuan_data_pada, dibuat_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Dusun I / RW 01', '081200000000', ?, ?)`,
      [buatKodePeserta(), pinHash, namaP, enkripsiNik(nik, kunci.nikEnkripsi), hashNik(nik, kunci.nikHmac), samarkanNik(nik),
        jk, tglLahir, waktu, waktu]);
    const d = await conn.query(
      `INSERT INTO pendaftaran (peserta_id, kelas_id, created_at, status_pendaftaran, diputuskan_oleh, diputuskan_pada)
       VALUES (?, ?, ?, 'DISETUJUI', ?, ?)`, [p.insertId, kelasId, waktu, idStaf.selektor, waktu]);
    // Presensi sesi 1–5 sudah terisi (sesi 6 = sesi hari ini/terakhir, dikosongkan untuk dicoba).
    for (let s = 0; s < 5; s += 1) {
      const status = (i + s) % 11 === 0 ? 'ALFA' : (i + s) % 7 === 0 ? 'IZIN' : 'HADIR';
      await conn.query(
        `INSERT INTO presensi (pendaftaran_id, sesi_id, status_hadir, dicatat_oleh, dicatat_pada, sync_key)
         VALUES (?, ?, ?, ?, ?, ?)`, [d.insertId, sesiId[s], status, idStaf.instruktur, `${tanggalSesi[s]} 03:00:00`, `SEED-K${kelasId}-S${sesiId[s]}-P${d.insertId}`]);
    }
  }
  log(`kelas ${nama} (BERJALAN) + 10 sesi + ${PESERTA_BERJALAN.length} peserta DISETUJUI + presensi sesi 1–5`);
}

async function isiContoh(pool, { sandi, kunci = null, sekarang = new Date(), log = () => {} }) {
  if (!sandi || sandi.length < 8) throw new Error('SEED_STAFF_PASSWORD minimal 8 karakter.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const idStaf = {};
    for (const s of STAF) {
      const ada = await conn.query('SELECT pengguna_id FROM pengguna WHERE username = ?', [s.username]);
      if (ada.length) {
        // Akun contoh yang sudah ada: sandi diselaraskan dengan SEED_STAFF_PASSWORD saat ini (hanya pengembangan).
        await conn.query('UPDATE pengguna SET password_hash = ?, aktif = TRUE WHERE pengguna_id = ?', [await hashRahasia(sandi), ada[0].pengguna_id]);
        idStaf[s.username] = ada[0].pengguna_id;
        log(`akun ${s.username}: sandi diperbarui dari SEED_STAFF_PASSWORD`);
        continue;
      }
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
    if (kunci && kunci.nikEnkripsi && kunci.nikHmac) await isiKelasBerjalan(conn, idStaf, { kunci, sekarang, log });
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
  isiContoh(pool, { sandi: process.env.SEED_STAFF_PASSWORD, kunci: config.kunci, log: (s) => console.log(s) })
    .then(() => console.log('data contoh selesai'))
    .catch((err) => { console.error('gagal mengisi data contoh:', err.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
