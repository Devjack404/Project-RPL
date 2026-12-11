// Halaman galat HTML bergaya M3 (404, 403, 409, 500) untuk tamu, Pemuda, dan staf.
// Tidak pernah menampilkan jejak galat, path server, atau apakah data yang diminta ada.

const LABEL_BERANDA = { SELEKTOR: 'Ke antrean seleksi', PENGURUS: 'Ke antrean seleksi', INSTRUKTUR: 'Ke presensi' };

/** Tombol kembali sesuai peran: staf ke halaman awal perannya, Pemuda ke status, tamu ke daftar kelas. */
function tujuanKembali(req) {
  // Dimuat di sini agar tidak melingkar dengan middleware/peran yang juga memakai modul ini.
  const { berandaPeran } = require('../middleware/peran');
  if (req.pengguna) return { href: berandaPeran(req.pengguna.peran), label: LABEL_BERANDA[req.pengguna.peran] || 'Ke halaman awal' };
  if (req.peserta) return { href: '/pemuda/status', label: 'Ke status saya' };
  return { href: '/kelas', label: 'Lihat daftar kelas' };
}

const ISI = {
  404: { ikon: 'search_off', judul: 'Halaman tidak ditemukan',
    pesan: 'Alamat yang kamu buka tidak ada atau sudah tidak dipakai. Periksa lagi alamatnya, atau kembali lewat tombol di bawah.' },
  403: { ikon: 'lock', judul: 'Kamu tidak punya akses',
    pesan: 'Halaman ini tidak bisa dibuka dengan akun yang sedang kamu pakai.' },
  500: { ikon: 'error', judul: 'Terjadi kesalahan',
    pesan: 'Server sedang bermasalah. Coba lagi beberapa saat.' },
};

/**
 * Kirim halaman galat. ubah: { judul, pesan, ikon, kembali } menimpa isi bawaan.
 * Bila render gagal, jatuh ke teks polos singkat (tetap tanpa jejak galat).
 */
function tampilGalat(req, res, status, ubah = {}) {
  const dasar = ISI[status] || { ikon: 'error', judul: 'Permintaan tidak bisa diproses', pesan: ISI[500].pesan };
  const isi = { ...dasar, ...ubah };
  res.status(status).set('Cache-Control', 'no-store');
  return res.render('pages/galat', {
    title: isi.judul, kode: status, ikon: isi.ikon, judul: isi.judul, pesan: isi.pesan,
    kembali: ubah.kembali || tujuanKembali(req),
    pengguna: req.pengguna || null, peserta: req.pengguna ? null : (req.peserta || null),
  }, (err, html) => {
    if (err) return res.type('text/plain; charset=utf-8').send(isi.judul);
    return res.type('html').send(html);
  });
}

module.exports = { tampilGalat, tujuanKembali };
