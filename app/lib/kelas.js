// Aturan KelasPelatihan tanpa basis data (G2 class diagram). Fungsi murni, mudah diuji.

/** Ambang minimal peserta per angkatan (REQ-F10, KD-03; Permendesa PDTT 5/2024 Ps 13 ayat (1) sebagai acuan). */
const AMBANG_PESERTA = 20;

/**
 * KelasPelatihan.perluPeringatanPeserta(): true selama kelas DIBUKA atau KUOTA_PENUH (prasyarat REQ-F10)
 * dan peserta DISETUJUI kurang dari 20. Hanya peringatan; tidak memblokir proses apa pun (kriteria 2).
 */
function perluPeringatanPeserta(status, disetujui) {
  return ['DIBUKA', 'KUOTA_PENUH'].includes(status) && Number(disetujui) < AMBANG_PESERTA;
}

/** Teks peringatan di layar informasi kuota (P-1.2 langkah 7). */
const pesanPeringatanPeserta = (disetujui) =>
  `Peserta diterima baru ${disetujui}, kurang dari ${AMBANG_PESERTA} per angkatan. Ini hanya peringatan; seleksi dan kelas tetap bisa berjalan.`;

/** Ikon tampilan per jenis keterampilan (kartu kelas di beranda dan /kelas). Jenis lain memakai 'school'. */
const IKON_JENIS = { 'Tata busana': 'apparel', Elektronika: 'build', Perikanan: 'phishing', 'Desain dan multimedia': 'palette', 'Tata boga': 'restaurant' };

module.exports = { IKON_JENIS, AMBANG_PESERTA, perluPeringatanPeserta, pesanPeringatanPeserta };
