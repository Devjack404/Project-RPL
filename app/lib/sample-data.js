// Data contoh statis untuk layar yang belum tersambung ke basis data (presensi, status pemuda).
// Antrean seleksi sudah memakai data sungguhan (services/seleksi.js).
// Semua nama, NIK, dan PIN di sini fiktif. NIK utuh tidak dipakai di layar mana pun
// selain halaman detail Selektor (REQ-N01): di sini hanya ada NIK samaran.

// Profil desa kini pengaturan server (config/desa.js), dipakai bersama formulir sungguhan.
const DESA = require('../config/desa');

const KELAS = [
  { id: 1, nama: 'Menjahit Dasar', jenis: 'Tata busana', status: 'DIBUKA', kuota: 30, disetujui: 24,
    mulai: '5 Jan 2027', selesai: '16 Feb 2027' },
  { id: 2, nama: 'Servis Ponsel', jenis: 'Elektronika', status: 'DIBUKA', kuota: 20, disetujui: 17,
    mulai: '12 Jan 2027', selesai: '23 Feb 2027' },
  { id: 3, nama: 'Barista Kopi Lokal', jenis: 'Tata boga', status: 'KUOTA_PENUH', kuota: 30, disetujui: 30,
    mulai: '6 Jan 2027', selesai: '17 Feb 2027' },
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

module.exports = { DESA, KELAS, PESERTA_KELAS, SESI, PEMUDA, PRESENSI_PEMUDA };
