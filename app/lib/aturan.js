// Aturan pemeriksaan pendaftaran (PSPEC P-1.1): REQ-D03 batas usia dan REQ-D04 NIK.
// Fungsi murni tanpa basis data, agar mudah diuji. Pesan sama dengan public/js/pages/pendaftaran.js.
// Tidak ada pesan yang memuat NIK.

const PESAN = {
  nikAngka: 'NIK hanya berisi angka.',
  nikPanjang: 'NIK harus 16 angka.',
  nikPola: 'NIK tidak valid. Periksa lagi KTP/KK.',
  nikTanggal: 'Bagian tanggal atau bulan lahir di NIK tidak valid. Periksa lagi KTP/KK.',
  nikCocok: 'Tanggal lahir di NIK tidak cocok dengan tanggal lahir atau jenis kelamin yang diisi. Periksa lagi KTP/KK.',
  wilayah: 'Kode wilayah di NIK berbeda dari desa ini. Tetap bisa mendaftar; Selektor akan memeriksa domisili.',
  usia: 'Pendaftar wajib berusia 18 hingga 29 tahun.',
};

const USIA_MIN = 18;
const USIA_MAKS = 29;

/** 'YYYY-MM-DD' yang benar-benar ada di kalender, atau null. */
function uraiTanggal(teks) {
  if (typeof teks !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(teks)) return null;
  const [y, m, d] = teks.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d };
}

/**
 * Usia dalam tahun penuh pada tanggal tertentu (REQ-D03).
 * Lahir 29 Feb: genap usia pada 1 Mar di tahun bukan kabisat.
 */
function hitungUsia(tanggalLahir, hariIni) {
  const l = typeof tanggalLahir === 'string' ? uraiTanggal(tanggalLahir) : tanggalLahir;
  const h = typeof hariIni === 'string' ? uraiTanggal(hariIni) : hariIni;
  let u = h.y - l.y;
  if (h.m < l.m || (h.m === l.m && h.d < l.d)) u -= 1;
  return u;
}

/** true bila 18 ≤ usia ≤ 29 (tepat 30 ditolak). */
function usiaDiterima(tanggalLahir, hariIni) {
  const u = hitungUsia(tanggalLahir, hariIni);
  return u >= USIA_MIN && u <= USIA_MAKS;
}

/**
 * Pemeriksaan NIK sederhana REQ-D04 (a)–(f).
 * @returns {{ ok: true, peringatan: string[] } | { ok: false, pesan: string, aturan: string }}
 */
function periksaNik(nik, tanggalLahir, jenisKelamin, kodeKecamatanDesa) {
  if (typeof nik !== 'string' || !/^\d+$/.test(nik)) return { ok: false, aturan: 'a', pesan: PESAN.nikAngka };
  if (nik.length !== 16) return { ok: false, aturan: 'a', pesan: PESAN.nikPanjang };
  // (e) tidak semua angka sama; 4 digit terakhir bukan 0000
  if (/^(\d)\1{15}$/.test(nik) || nik.slice(12) === '0000') return { ok: false, aturan: 'e', pesan: PESAN.nikPola };
  // (b) digit 7–8: 01–31 atau 41–71 (perempuan); (c) digit 9–10: 01–12
  const dd = Number(nik.slice(6, 8));
  const mm = Number(nik.slice(8, 10));
  const ddOk = (dd >= 1 && dd <= 31) || (dd >= 41 && dd <= 71);
  if (!ddOk) return { ok: false, aturan: 'b', pesan: PESAN.nikTanggal };
  if (mm < 1 || mm > 12) return { ok: false, aturan: 'c', pesan: PESAN.nikTanggal };
  // (d) digit 7–12 = DDMMYY dari tanggal lahir, DD + 40 untuk perempuan
  const l = uraiTanggal(tanggalLahir);
  if (!l || (jenisKelamin !== 'L' && jenisKelamin !== 'P')) return { ok: false, aturan: 'd', pesan: PESAN.nikCocok };
  const harap = String(l.d + (jenisKelamin === 'P' ? 40 : 0)).padStart(2, '0')
    + String(l.m).padStart(2, '0') + String(l.y % 100).padStart(2, '0');
  if (nik.slice(6, 12) !== harap) return { ok: false, aturan: 'd', pesan: PESAN.nikCocok };
  // (f) kode kecamatan lain: hanya peringatan
  const peringatan = [];
  if (kodeKecamatanDesa && nik.slice(0, 6) !== kodeKecamatanDesa) peringatan.push('WILAYAH_BERBEDA');
  return { ok: true, peringatan };
}

/** 3302122810050012 → 3302xxxxxxxx0012 (kolom nik_samaran). */
function samarkanNik(nik) {
  return nik.slice(0, 4) + 'x'.repeat(8) + nik.slice(12);
}

/** PIN 6 angka yang tidak mudah ditebak (angka sama semua atau berurutan). */
function pinLemah(pin) {
  return /^(\d)\1{5}$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin);
}

/** Nomor WA Indonesia → bentuk 08…; null bila tidak valid. */
function normalisasiWa(teks) {
  if (typeof teks !== 'string') return null;
  const v = teks.replace(/[\s-]/g, '');
  if (!/^(\+62|62|0)8\d{7,11}$/.test(v)) return null;
  return v.replace(/^(\+62|62)/, '0');
}

module.exports = {
  PESAN, USIA_MIN, USIA_MAKS, uraiTanggal, hitungUsia, usiaDiterima, periksaNik, samarkanNik, pinLemah, normalisasiWa,
};
