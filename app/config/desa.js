// Profil desa yang dilayani (pengaturan server, bukan tabel; lihat REQ-F09).
// Dipakai formulir pendaftaran dan pemeriksaan NIK di server.
module.exports = {
  nama: 'Desa Sukamaju',
  kodeKecamatan: '330212', // digit 1–6 NIK warga setempat (peringatan REQ-D04 f)
  dusunRw: ['Dusun I / RW 01', 'Dusun I / RW 02', 'Dusun II / RW 03', 'Dusun II / RW 04', 'Dusun III / RW 05'],
};
