// Data contoh statis untuk prototipe UI (belum ada backend/basis data).
// Semua nama, NIK, dan PIN di sini fiktif. NIK utuh tidak dipakai di layar mana pun
// selain halaman detail Selektor (REQ-N01): di sini hanya ada NIK samaran.

const DESA = {
  nama: 'Desa Sukamaju',
  kodeKecamatan: '330212', // digit 1–6 NIK warga setempat (untuk peringatan REQ-D04 f)
  dusunRw: ['Dusun I / RW 01', 'Dusun I / RW 02', 'Dusun II / RW 03', 'Dusun II / RW 04', 'Dusun III / RW 05'],
};

const KELAS = [
  { id: 1, nama: 'Menjahit Dasar', jenis: 'Tata busana', status: 'DIBUKA', kuota: 30, disetujui: 24,
    mulai: '5 Jan 2027', selesai: '16 Feb 2027' },
  { id: 2, nama: 'Servis Ponsel', jenis: 'Elektronika', status: 'DIBUKA', kuota: 20, disetujui: 17,
    mulai: '12 Jan 2027', selesai: '23 Feb 2027' },
  { id: 3, nama: 'Barista Kopi Lokal', jenis: 'Tata boga', status: 'KUOTA_PENUH', kuota: 30, disetujui: 30,
    mulai: '6 Jan 2027', selesai: '17 Feb 2027' },
];

// Antrean seleksi: urut created_at naik (REQ-F02). NIK hanya samaran.
const ANTREAN = [
  { id: 101, nama: 'Budi Santoso', nikSamaran: '3302xxxxxxxx0012', jk: 'L', usia: 21, dusun: 'Dusun II / RW 03', daftar: '3 Des 2026, 08.12' },
  { id: 102, nama: 'Rina Wulandari', nikSamaran: '3302xxxxxxxx0047', jk: 'P', usia: 19, dusun: 'Dusun I / RW 01', daftar: '3 Des 2026, 09.40' },
  { id: 103, nama: 'Agus Prasetyo', nikSamaran: '3374xxxxxxxx0003', jk: 'L', usia: 26, dusun: 'Dusun III / RW 05', daftar: '4 Des 2026, 13.05', wilayahBeda: true },
  { id: 104, nama: 'Siti Nurhaliza', nikSamaran: '3302xxxxxxxx0021', jk: 'P', usia: 23, dusun: 'Dusun I / RW 02', daftar: '5 Des 2026, 07.58' },
  { id: 105, nama: 'Dimas Saputra', nikSamaran: '3302xxxxxxxx0105', jk: 'L', usia: 18, dusun: 'Dusun II / RW 04', daftar: '6 Des 2026, 16.21' },
];

const ALASAN_TOLAK = [
  'Domisili di luar wilayah desa yang dilayani',
  'Data tidak sesuai saat verifikasi langsung',
  'Pendaftar membatalkan sendiri',
];

// Peserta kelas untuk presensi: hanya nama (tanpa NIK), sesuai data yang boleh disimpan di HP.
const PESERTA_KELAS = [
  'Ahmad Fauzi', 'Ani Rahmawati', 'Bayu Nugroho', 'Citra Lestari', 'Dewi Anggraini', 'Eko Saputro',
  'Fajar Ramadhan', 'Fitri Handayani', 'Gilang Pratama', 'Hana Safitri', 'Indra Kurniawan', 'Intan Permata',
  'Joko Susilo', 'Kartika Sari', 'Lina Marlina', 'Muhammad Rizki', 'Nanda Putri', 'Oki Setiawan',
  'Putri Ayu', 'Rudi Hartono', 'Sari Indah', 'Tono Wijaya', 'Wulan Dari', 'Yoga Aditya',
].map((nama, i) => ({ id: 201 + i, nama, hadirSebelumnya: [7, 6, 7, 5, 7, 7, 6, 7, 4, 7, 7, 6, 7, 7, 5, 7, 6, 7, 7, 3, 7, 6, 7, 7][i] }));

const SESI = Array.from({ length: 10 }, (_, i) => ({
  nomor: i + 1,
  tanggal: ['5 Jan', '7 Jan', '12 Jan', '14 Jan', '19 Jan', '21 Jan', '26 Jan', '28 Jan', '2 Feb', '4 Feb'][i],
  jp: 4,
}));

// Portal pemuda: beberapa keadaan untuk satu peserta.
const PEMUDA = {
  nama: 'Budi Santoso',
  kode: 'DM-7K3Q9P',
  kelas: KELAS[0],
};

const PRESENSI_PEMUDA = {
  lulus: ['HADIR', 'HADIR', 'HADIR', 'IZIN', 'HADIR', 'HADIR', 'HADIR', 'HADIR', 'HADIR', 'HADIR'],
  tidakLulus: ['HADIR', 'ALFA', 'HADIR', 'IZIN', 'HADIR', 'HADIR', 'ALFA', 'HADIR', 'HADIR', 'HADIR'],
  berjalan: ['HADIR', 'HADIR', 'IZIN', 'HADIR', 'HADIR', 'HADIR', null, null, null, null],
};

module.exports = { DESA, KELAS, ANTREAN, ALASAN_TOLAK, PESERTA_KELAS, SESI, PEMUDA, PRESENSI_PEMUDA };
