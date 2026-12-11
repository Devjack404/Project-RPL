// Data contoh (G1 REQ-F11: kelas boleh diisi sebagai data contoh untuk prototipe).
// Akun staf satu per peran (+ Selektor kedua untuk uji kuota bersamaan), dua kelas DIBUKA
// masing-masing 10 sesi, satu kelas BERJALAN berisi peserta untuk mencoba presensi, dan satu kelas BERJALAN
// yang sesi ke-10-nya sudah lewat untuk mencoba nilai praktik dan pengesahan kelulusan.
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
// `deskripsi` dan `topik` (keterangan tiap sesi) untuk dashboard pilih kelas: keputusan sementara di luar G1
// (README "Keputusan sementara", 12 Des 2026). Topik disimpan di sesi_pelatihan.keterangan yang sudah ada di G1.
const KELAS = [
  {
    nama: 'Menjahit Dasar', jenis: 'Tata busana', mulai: '2027-01-05', selesai: '2027-02-16', kuota: 30,
    instruktur: 'instruktur', status: 'DIBUKA',
    deskripsi: 'Belajar menjahit dari nol dengan mesin jahit listrik: mengukur badan, membuat pola, sampai menyelesaikan rok dan kemeja sendiri. Cocok untuk yang ingin menerima jahitan atau membuka usaha permak.',
    sesi: ['2027-01-05', '2027-01-07', '2027-01-12', '2027-01-14', '2027-01-19',
      '2027-01-21', '2027-01-26', '2027-01-28', '2027-02-02', '2027-02-04'],
    topik: [
      'Mengenal mesin jahit, jarum, benang, dan keselamatan kerja',
      'Latihan jahitan lurus, lengkung, dan sudut di kain perca',
      'Mengambil ukuran badan dan mencatatnya',
      'Membuat pola dasar rok di kertas',
      'Memotong kain sesuai pola dan arah serat',
      'Menjahit rok: kampuh, ritsleting, dan ban pinggang',
      'Membuat pola dasar kemeja',
      'Menjahit kemeja: kerah, lengan, dan kancing',
      'Finishing, permak, dan menghitung harga jahitan',
      'Uji praktik: menjahit satu rok sesuai ukuran',
    ],
  },
  {
    nama: 'Servis Ponsel', jenis: 'Elektronika', mulai: '2027-01-12', selesai: '2027-02-23', kuota: 20,
    instruktur: 'instruktur2', status: 'DIBUKA',
    deskripsi: 'Memperbaiki kerusakan ponsel Android yang paling sering ditemui: ganti layar, baterai, konektor cas, dan instal ulang. Peserta belajar memakai solder, multimeter, dan alat bongkar dengan aman.',
    sesi: ['2027-01-12', '2027-01-14', '2027-01-19', '2027-01-21', '2027-01-26',
      '2027-01-28', '2027-02-02', '2027-02-04', '2027-02-09', '2027-02-11'],
    topik: [
      'Mengenal komponen ponsel dan alat servis',
      'Keselamatan kerja, antistatis, dan membongkar ponsel',
      'Memakai multimeter untuk mengukur arus dan tegangan',
      'Teknik solder dan solder uap (blower)',
      'Mengganti konektor cas dan baterai',
      'Mengganti layar LCD dan touchscreen',
      'Memperbaiki tombol, speaker, dan mikrofon',
      'Instal ulang (flashing) dan mengatasi bootloop',
      'Melayani pelanggan, garansi, dan menghitung ongkos servis',
      'Uji praktik: mendiagnosis dan memperbaiki satu ponsel',
    ],
  },
];

// Kelas tambahan untuk dashboard pilih kelas: satu DIBUKA dan satu KUOTA_PENUH. Dibuat paling akhir agar
// nomor kelas contoh yang lain (dipakai pengujian) tidak bergeser.
const KELAS_DASHBOARD = [
  {
    nama: 'Budidaya Lele Bioflok', jenis: 'Perikanan', mulai: '2027-01-09', selesai: '2027-03-13', kuota: 25,
    instruktur: 'instruktur2', status: 'DIBUKA', jam: ['08:00:00', '11:00:00'], // 15.00–18.00 WIB
    deskripsi: 'Beternak lele di kolam bulat bioflok yang hemat lahan dan air: menyiapkan kolam, menebar benih, memberi pakan, menjaga kualitas air, sampai panen dan menghitung untung.',
    sesi: ['2027-01-09', '2027-01-16', '2027-01-23', '2027-01-30', '2027-02-06',
      '2027-02-13', '2027-02-20', '2027-02-27', '2027-03-06', '2027-03-13'],
    topik: [
      'Mengenal sistem bioflok dan peluang usaha lele',
      'Menyiapkan kolam bulat dan aerasi',
      'Membuat flok: probiotik, molase, dan garam',
      'Memilih dan menebar benih',
      'Pakan: jenis, takaran, dan jadwal',
      'Mengukur kualitas air: pH, amonia, dan suhu',
      'Mencegah dan menangani penyakit lele',
      'Sortir ukuran dan perawatan harian',
      'Panen, pascapanen, dan pemasaran',
      'Uji praktik: menyiapkan kolam dan mengukur kualitas air',
    ],
  },
  {
    nama: 'Desain Grafis dengan HP', jenis: 'Desain dan multimedia', mulai: '2027-01-04', selesai: '2027-02-03', kuota: 15,
    instruktur: 'instruktur', status: 'KUOTA_PENUH', jam: ['06:00:00', '09:00:00'], // 13.00–16.00 WIB
    deskripsi: 'Membuat poster, konten media sosial, dan logo sederhana untuk UMKM desa hanya dengan HP dan aplikasi gratis. Peserta pulang membawa portofolio lima karya.',
    sesi: ['2027-01-04', '2027-01-06', '2027-01-11', '2027-01-13', '2027-01-18',
      '2027-01-20', '2027-01-25', '2027-01-27', '2027-02-01', '2027-02-03'],
    topik: [
      'Dasar desain: komposisi, warna, dan huruf',
      'Mengenal aplikasi desain gratis di HP',
      'Memotret produk dengan cahaya alami',
      'Mengedit foto produk',
      'Membuat poster promosi',
      'Membuat konten media sosial berseri',
      'Membuat logo sederhana untuk UMKM',
      'Membuat kemasan dan label produk',
      'Menyusun portofolio dan menentukan tarif',
      'Uji praktik: desain satu paket promosi UMKM',
    ],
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

// Kelas keempat untuk mencoba nilai praktik dan pengesahan (REQ-F04, REQ-D02): BERJALAN, sesi 1–10 sudah lewat
// (sesi 10 tiga hari lalu), instruktur yang sama dengan Barista. Setiap baris = [nama, jk, presensi 10 sesi, nilai].
// H = HADIR, I = IZIN, A = ALFA, '-' = presensi sesi itu belum terkirim ke server.
const PESERTA_DINILAI = [
  ['Agus Salim', 'L', 'HHHHIHHHIH', '74.90'], // TC-002: 8 hadir, 74,90 → tidak lulus
  ['Bella Oktaviani', 'P', 'HHAHHHHAHH', '75.00'], // batas: 8 hadir, 75,00 → lulus
  ['Candra Wijaya', 'L', 'HIHHIHHIHH', '90.00'], // 7 hadir + 3 izin → tidak lulus
  ['Dian Puspita', 'P', 'HHHHHHHHHH', '88.50'],
  ['Erik Gunawan', 'L', 'HHHHHIHHHH', '74.99'], // 74,99 → tidak lulus (tanpa pembulatan)
  ['Farah Nabila', 'P', 'HHHAHHHHHH', '81.25'],
  ['Galih Prakoso', 'L', 'HHIHHHAHHH', '79.00'],
  ['Hesti Wulandari', 'P', 'HHHHHHHHHH', null], // nilai belum diisi → belum dapat dievaluasi
  ['Irfan Hakim', 'L', 'HHHHHHHHH-', '85.00'], // presensi sesi 10 belum terkirim → belum dapat dievaluasi
  ['Jihan Aulia', 'P', 'HAHIHAHIHH', '92.00'], // 6 hadir → tidak lulus
];
const KODE_HADIR = { H: 'HADIR', I: 'IZIN', A: 'ALFA' };
// Kode peserta tetap untuk kelas Roasting agar login Pemuda (REQ-F06) dan unduh surat (REQ-D06) mudah dicoba.
// Semua PIN contoh = 604281. Urutan sama dengan PESERTA_DINILAI.
const KODE_ROASTING = ['DM-RSTK22', 'DM-RSTK23', 'DM-RSTK24', 'DM-RSTK25', 'DM-RSTK26',
  'DM-RSTK27', 'DM-RSTK28', 'DM-RSTK29', 'DM-RSTK32', 'DM-RSTK33'];

async function isiKelasDinilai(conn, idStaf, { kunci, sekarang, log }) {
  const nama = 'Roasting Kopi Lokal';
  const [ada] = await conn.query('SELECT kelas_id FROM kelas_pelatihan WHERE nama_kelas = ?', [nama]);
  if (ada) {
    // Basis data lama (kode acak): samakan kode peserta kelas ini dengan KODE_ROASTING.
    for (let i = 0; i < PESERTA_DINILAI.length; i += 1) {
      await conn.query(
        `UPDATE peserta s JOIN pendaftaran d ON d.peserta_id = s.peserta_id SET s.kode_peserta = ?
          WHERE d.kelas_id = ? AND s.nama = ? AND s.kode_peserta <> ?`, [KODE_ROASTING[i], ada.kelas_id, PESERTA_DINILAI[i][0], KODE_ROASTING[i]]);
    }
    return;
  }
  const { tentukanStatus } = require('../lib/kelulusan');
  const hariIni = tanggalDiZona(sekarang, 'Asia/Jakarta');
  const tanggalSesi = Array.from({ length: 10 }, (_, i) => tambahHari(hariIni, -30 + i * 3)); // sesi 10 = 3 hari lalu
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
  const pinHash = await hashRahasia('604281');
  const waktu = `${tambahHari(tanggalSesi[0], -20)} 02:00:00`;
  const waktuNilai = `${tanggalSesi[9]} 05:00:00`;
  for (let i = 0; i < PESERTA_DINILAI.length; i += 1) {
    const [namaP, jk, pola, nilai] = PESERTA_DINILAI[i];
    const lahir = { y: 1999 + (i % 8), m: ((i + 3) % 12) + 1, d: ((i + 5) % 27) + 1 };
    const nik = '330212' + String(lahir.d + (jk === 'P' ? 40 : 0)).padStart(2, '0') + String(lahir.m).padStart(2, '0')
      + String(lahir.y % 100).padStart(2, '0') + String(9101 + i);
    const tglLahir = `${lahir.y}-${String(lahir.m).padStart(2, '0')}-${String(lahir.d).padStart(2, '0')}`;
    const p = await conn.query(
      `INSERT INTO peserta (kode_peserta, pin_hash, nama, nik_enkripsi, nik_hash, nik_samaran, jenis_kelamin, tanggal_lahir,
         dusun_rw, no_wa, persetujuan_data_pada, dibuat_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Dusun III / RW 02', '081200000000', ?, ?)`,
      [KODE_ROASTING[i], pinHash, namaP, enkripsiNik(nik, kunci.nikEnkripsi), hashNik(nik, kunci.nikHmac), samarkanNik(nik),
        jk, tglLahir, waktu, waktu]);
    const d = await conn.query(
      `INSERT INTO pendaftaran (peserta_id, kelas_id, created_at, status_pendaftaran, diputuskan_oleh, diputuskan_pada)
       VALUES (?, ?, ?, 'DISETUJUI', ?, ?)`, [p.insertId, kelasId, waktu, idStaf.selektor, waktu]);
    let tercatat = 0;
    let hadir = 0;
    for (let s = 0; s < 10; s += 1) {
      const kode = KODE_HADIR[pola[s]];
      if (!kode) continue;
      tercatat += 1;
      if (kode === 'HADIR') hadir += 1;
      await conn.query(
        `INSERT INTO presensi (pendaftaran_id, sesi_id, status_hadir, dicatat_oleh, dicatat_pada, sync_key)
         VALUES (?, ?, ?, ?, ?, ?)`, [d.insertId, sesiId[s], kode, idStaf.instruktur, `${tanggalSesi[s]} 03:00:00`, `SEED-K${kelasId}-S${sesiId[s]}-P${d.insertId}`]);
    }
    if (nilai !== null) {
      const e = await conn.query(
        `INSERT INTO evaluasi_praktik (pendaftaran_id, instruktur_id, nilai_praktik, dinilai_pada, status_kelulusan)
         VALUES (?, ?, ?, ?, ?)`, [d.insertId, idStaf.instruktur, nilai, waktuNilai, tentukanStatus({ sesiTercatat: tercatat, hadir, nilai })]);
      await conn.query(
        `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, waktu_aksi)
         VALUES ('STAF', ?, 'EVALUASI', ?, 'ISI_NILAI', NULL, ?, ?)`, [idStaf.instruktur, e.insertId, nilai, waktuNilai]);
    }
  }
  log(`kelas ${nama} (BERJALAN, sesi 10 sudah lewat) + ${PESERTA_DINILAI.length} peserta + presensi + nilai contoh`);
}

/** Petunjuk login Pemuda contoh (dicetak di akhir `npm run db:isi`). */
function petunjukPemuda() {
  return PESERTA_DINILAI.map(([nama, , , nilai], i) => `  ${KODE_ROASTING[i]}  ${nama}${nilai === null ? ' (nilai belum diisi)' : ''}`).join('\n');
}

/**
 * Kelas terjadwal (DIBUKA / KUOTA_PENUH) + 10 sesi berisi topik. Kelas yang sudah ada dilewati, tetapi
 * deskripsi dan topik sesi yang masih kosong diisi (basis data lama dari sebelum dashboard pilih kelas).
 */
async function isiKelasTerjadwal(conn, idStaf, k, log) {
  const [jamMulai, jamSelesai] = k.jam || [JAM_MULAI_UTC, JAM_SELESAI_UTC];
  const [ada] = await conn.query('SELECT kelas_id FROM kelas_pelatihan WHERE nama_kelas = ?', [k.nama]);
  if (ada) {
    await conn.query('UPDATE kelas_pelatihan SET deskripsi = ? WHERE kelas_id = ? AND deskripsi IS NULL', [k.deskripsi, ada.kelas_id]);
    for (let i = 0; i < k.topik.length; i += 1) {
      await conn.query('UPDATE sesi_pelatihan SET keterangan = ? WHERE kelas_id = ? AND nomor_sesi = ? AND keterangan IS NULL',
        [k.topik[i], ada.kelas_id, i + 1]);
    }
    return;
  }
  const r = await conn.query(
    `INSERT INTO kelas_pelatihan (nama_kelas, jenis_keterampilan, deskripsi, tanggal_mulai, tanggal_selesai, kuota_maks,
       instruktur_id, status_kelas, dibuat_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
    [k.nama, k.jenis, k.deskripsi, k.mulai, k.selesai, k.kuota, idStaf[k.instruktur], k.status],
  );
  for (let i = 0; i < k.sesi.length; i += 1) {
    await conn.query(
      `INSERT INTO sesi_pelatihan (kelas_id, nomor_sesi, waktu_mulai, waktu_selesai, durasi_jp, keterangan)
       VALUES (?, ?, ?, ?, 4, ?)`,
      [r.insertId, i + 1, `${k.sesi[i]} ${jamMulai}`, `${k.sesi[i]} ${jamSelesai}`, k.topik[i]],
    );
  }
  log(`kelas ${k.nama} (${k.status}) + 10 sesi bertopik`);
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
    for (const k of KELAS) await isiKelasTerjadwal(conn, idStaf, k, log);
    if (kunci && kunci.nikEnkripsi && kunci.nikHmac) await isiKelasBerjalan(conn, idStaf, { kunci, sekarang, log });
    if (kunci && kunci.nikEnkripsi && kunci.nikHmac) await isiKelasDinilai(conn, idStaf, { kunci, sekarang, log });
    for (const k of KELAS_DASHBOARD) await isiKelasTerjadwal(conn, idStaf, k, log);
    await conn.commit();
    return idStaf;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { isiContoh, STAF, KELAS, KELAS_DASHBOARD, KODE_ROASTING, PESERTA_DINILAI };

if (require.main === module) {
  const { config } = require('../config');
  const { buatPool } = require('./pool');
  if (config.produksi) { console.error('Data contoh tidak boleh diisi di produksi.'); process.exit(1); }
  const pool = buatPool(config.dbMigrasi);
  isiContoh(pool, { sandi: process.env.SEED_STAFF_PASSWORD, kunci: config.kunci, log: (s) => console.log(s) })
    .then(() => console.log(`data contoh selesai\nLogin Pemuda kelas Roasting Kopi Lokal di /pemuda/masuk (PIN semua 604281):\n${petunjukPemuda()}`))
    .catch((err) => { console.error('gagal mengisi data contoh:', err.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
