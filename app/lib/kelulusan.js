// Aturan nilai praktik (REQ-F04) dan kelulusan dua syarat (REQ-D02, PSPEC P-3.3).
// Fungsi murni tanpa basis data. Nilai dibandingkan sebagai bilangan bulat perseratus
// (74,90 → 7490) agar tidak ada pembulatan atau galat bilangan pecahan.

const JUMLAH_SESI = 10;
const MIN_HADIR = 8;
const MIN_NILAI_PERSERATUS = 7500; // 75,00

const PESAN = {
  nilaiFormat: 'Nilai berupa angka 0 sampai 100, paling banyak dua angka di belakang koma. Contoh: 82,50.',
  nilaiRentang: 'Nilai harus di antara 0 dan 100.',
  belumLengkap: 'Presensi 10 sesi atau nilai belum lengkap',
};

/**
 * Baca isian nilai (teks "74,90" / "74.9" atau angka 74.9).
 * @returns {{ ok: true, nilai: string } | { ok: false, pesan: string }} nilai dalam bentuk "74.90" (DECIMAL(5,2)).
 */
function bacaNilai(isian) {
  let teks;
  if (typeof isian === 'number') {
    if (!Number.isFinite(isian)) return { ok: false, pesan: PESAN.nilaiFormat };
    teks = String(isian);
  } else if (typeof isian === 'string') {
    teks = isian.trim().replace(',', '.');
  } else {
    return { ok: false, pesan: PESAN.nilaiFormat };
  }
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(teks);
  if (!m) return { ok: false, pesan: /^-/.test(teks) ? PESAN.nilaiRentang : PESAN.nilaiFormat };
  const perseratus = Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
  if (perseratus > 10000) return { ok: false, pesan: PESAN.nilaiRentang };
  return { ok: true, nilai: keTeks(perseratus) };
}

/** "74.90" (dari MariaDB atau bacaNilai) → 7490. */
function kePerseratus(nilai) {
  const [b, p = ''] = String(nilai).split('.');
  return Number(b) * 100 + Number(p.padEnd(2, '0').slice(0, 2));
}

const keTeks = (perseratus) => `${Math.floor(perseratus / 100)}.${String(perseratus % 100).padStart(2, '0')}`;

/**
 * Tabel keputusan P-3.3.
 * @param {{ sesiTercatat: number, hadir: number, nilai: string|null }} d
 *   sesiTercatat: jumlah sesi (dari 10) yang presensinya sudah diterima server untuk peserta ini;
 *   hadir: jumlah HADIR saja (IZIN dan ALFA tidak dihitung); nilai: "74.90" atau null.
 * @returns {'BELUM_DAPAT_DIEVALUASI'|'LULUS'|'TIDAK_LULUS'}
 */
function tentukanStatus({ sesiTercatat, hadir, nilai }) {
  if (sesiTercatat < JUMLAH_SESI || nilai === null || nilai === undefined) return 'BELUM_DAPAT_DIEVALUASI';
  return hadir >= MIN_HADIR && kePerseratus(nilai) >= MIN_NILAI_PERSERATUS ? 'LULUS' : 'TIDAK_LULUS';
}

/** Alasan singkat untuk layar bila belum dapat dievaluasi. */
function alasanBelum({ sesiTercatat, nilai }) {
  const a = [];
  if (sesiTercatat < JUMLAH_SESI) a.push(`Presensi baru ${sesiTercatat} dari ${JUMLAH_SESI} sesi`);
  if (nilai === null || nilai === undefined) a.push('Nilai belum diisi');
  return a.join(' · ');
}

module.exports = { JUMLAH_SESI, MIN_HADIR, PESAN, bacaNilai, kePerseratus, tentukanStatus, alasanBelum };
