// Profil penyelenggara (REQ-F09): pengaturan server, bukan tabel data dan bukan menu di aplikasi.
// Satu pemasangan DayaMuda melayani SATU desa dan SATU Karang Taruna (G1). Desa lain cukup memasang
// salinan aplikasi dan mengubah berkas ini; kode tidak perlu diubah. Yang mengubah: orang yang memasang
// server (pengurus inti yang paham teknis atau tim pengembang). Server perlu dijalankan ulang sesudahnya.
//
// Dipakai di: beranda "/", formulir pendaftaran (persetujuan data, pilihan dusun/RW, peringatan NIK),
// Surat Keterangan Hasil Pelatihan (kop dan tempat terbit), dan halaman laporan.
//
// Isi di bawah ini CONTOH untuk pengembangan dan demo. Ganti dengan data desa yang sebenarnya.
module.exports = {
  /** Nama desa, ditulis lengkap dengan kata "Desa". */
  nama: 'Desa Sukamaju',
  /** Digit 1–6 NIK warga setempat (kode provinsi, kabupaten, kecamatan). NIK lain hanya diberi peringatan (REQ-D04 f). */
  kodeKecamatan: '330212',
  /** Pilihan dusun/RW di formulir pendaftaran. */
  dusunRw: ['Dusun I / RW 01', 'Dusun I / RW 02', 'Dusun II / RW 03', 'Dusun II / RW 04', 'Dusun III / RW 05'],

  // ---- Penyelenggara (REQ-F09 masukan: nama Karang Taruna, alamat, kontak, VIN) ----
  /** Nama Karang Taruna, tampil di beranda, kop surat, dan persetujuan data. */
  karangTaruna: 'Karang Taruna Desa Sukamaju',
  /** Alamat sekretariat, satu baris. */
  alamat: 'Balai Desa Sukamaju, Jl. Raya Sukamaju No. 1',
  /** Kontak pengurus. Kosongkan ('') yang tidak ada; yang kosong tidak ditampilkan. */
  kontak: {
    whatsapp: '0812-3456-7890',
    email: '',
  },
  /** VIN Karang Taruna. Boleh kosong (REQ-F09 kriteria 1 dan 2). Bila diisi, tampil di kop surat. */
  vin: '',
};
