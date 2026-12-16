// Uji unit aturan REQ-D03 (usia) dan REQ-D04 (NIK), tanpa basis data.
const test = require('node:test');
const assert = require('node:assert/strict');
const a = require('../lib/aturan');
const { tanggalDiZona } = require('../lib/waktu');

test('REQ-D03 · TC-004: lahir 29 Okt 2008, daftar 28 Okt 2026 → ditolak (17 tahun)', () => {
  assert.equal(a.hitungUsia('2008-10-29', '2026-10-28'), 17);
  assert.equal(a.usiaDiterima('2008-10-29', '2026-10-28'), false);
});

test('REQ-D03: tepat 18 diterima, 17 tahun 364 hari ditolak', () => {
  assert.equal(a.usiaDiterima('2008-10-28', '2026-10-28'), true);
  assert.equal(a.usiaDiterima('2008-10-29', '2026-10-28'), false);
});

test('REQ-D03: 29 tahun 364 hari diterima, tepat 30 ditolak', () => {
  assert.equal(a.hitungUsia('1996-10-29', '2026-10-28'), 29);
  assert.equal(a.usiaDiterima('1996-10-29', '2026-10-28'), true);
  assert.equal(a.usiaDiterima('1996-10-28', '2026-10-28'), false);
});

test('REQ-D03: lahir 29 Feb genap usia pada 1 Mar di tahun bukan kabisat', () => {
  assert.equal(a.hitungUsia('2008-02-29', '2026-02-28'), 17);
  assert.equal(a.hitungUsia('2008-02-29', '2026-03-01'), 18);
});

test('tanggal hari ini memakai zona desa (WIB), bukan UTC', () => {
  // 28 Okt 2026 18.00 UTC = 29 Okt 2026 01.00 WIB
  assert.equal(tanggalDiZona(new Date('2026-10-28T18:00:00Z'), 'Asia/Jakarta'), '2026-10-29');
});

test('uraiTanggal menolak tanggal yang tidak ada', () => {
  assert.equal(a.uraiTanggal('2026-02-30'), null);
  assert.equal(a.uraiTanggal('28-10-2005'), null);
  assert.deepEqual(a.uraiTanggal('2005-10-28'), { y: 2005, m: 10, d: 28 });
});

const DESA = '330212';
const tolak = (nik, tgl, jk, aturan) => {
  const r = a.periksaNik(nik, tgl, jk, DESA);
  assert.equal(r.ok, false, `${nik} seharusnya ditolak`);
  if (aturan) assert.equal(r.aturan, aturan);
  if (nik) assert.ok(!r.pesan.includes(nik), 'pesan galat tidak boleh memuat NIK');
};

test('REQ-D04 (a): tepat 16 angka', () => {
  tolak('330212281005001', '2005-10-28', 'L', 'a'); // 15 angka
  tolak('33021228100500123', '2005-10-28', 'L', 'a'); // 17 angka
  tolak('33021228100500x2', '2005-10-28', 'L', 'a');
  tolak('', '2005-10-28', 'L', 'a');
});

test('REQ-D04 (b)(c): digit 7–8 tanggal 01–31 / 41–71, digit 9–10 bulan 01–12', () => {
  tolak('3302120010050012', '2005-10-28', 'L', 'b'); // 00
  tolak('3302123210050012', '2005-10-28', 'L', 'b'); // 32
  tolak('3302127210050012', '2005-10-28', 'P', 'b'); // 72
  tolak('3302122813050012', '2005-10-28', 'L', 'c'); // bulan 13
  tolak('3302122800050012', '2005-10-28', 'L', 'c'); // bulan 00
});

test('REQ-D04 (d): digit 7–12 cocok dengan tanggal lahir dan jenis kelamin', () => {
  assert.equal(a.periksaNik('3302122810050012', '2005-10-28', 'L', DESA).ok, true);
  tolak('3302122810050012', '2005-10-18', 'L', 'd'); // tanggal beda
  tolak('3302122810050012', '2005-10-28', 'P', 'd'); // perempuan harus +40
  assert.equal(a.periksaNik('3302126810050012', '2005-10-28', 'P', DESA).ok, true);
  tolak('3302126810050012', '2005-10-28', 'L', 'd');
  tolak('3302122810060012', '2005-10-28', 'L', 'd'); // tahun beda
});

test('REQ-D04 (e): tidak semua angka sama; 4 digit terakhir bukan 0000', () => {
  tolak('1111111111111111', '2011-11-11', 'L', 'e');
  tolak('3302122810050000', '2005-10-28', 'L', 'e');
});

test('REQ-D04 (f): kode kecamatan lain hanya peringatan', () => {
  const r = a.periksaNik('3374122810050012', '2005-10-28', 'L', DESA);
  assert.equal(r.ok, true);
  assert.deepEqual(r.peringatan, ['WILAYAH_BERBEDA']);
  assert.deepEqual(a.periksaNik('3302122810050012', '2005-10-28', 'L', DESA).peringatan, []);
});

// ---- REQ-D04: kasus batas tambahan (G1, aturan a–f) ----
const terima = (nik, tgl, jk, desa = DESA) => {
  const r = a.periksaNik(nik, tgl, jk, desa);
  assert.equal(r.ok, true, `${nik} seharusnya diterima`);
  return r;
};

test('REQ-D04 (a): bukan string, spasi, tanda hubung, dan tanda plus ditolak', () => {
  tolak(3302122810050012, '2005-10-28', 'L', 'a'); // angka JS, bukan teks
  tolak(null, '2005-10-28', 'L', 'a');
  tolak(undefined, '2005-10-28', 'L', 'a');
  tolak('3302 1228 1005 0012', '2005-10-28', 'L', 'a');
  tolak('330212-281005-0012', '2005-10-28', 'L', 'a');
  tolak(' 3302122810050012', '2005-10-28', 'L', 'a');
  tolak('+302122810050012', '2005-10-28', 'L', 'a');
});

test('REQ-D04 (b): batas tanggal 01, 31, 41, 71 diterima; 32–40 dan 72+ ditolak', () => {
  terima('3302120110050012', '2005-10-01', 'L');
  terima('3302123110050012', '2005-10-31', 'L');
  terima('3302124110050012', '2005-10-01', 'P');
  terima('3302127110050012', '2005-10-31', 'P');
  tolak('3302124010050012', '2005-10-28', 'P', 'b'); // 40: celah antara 31 dan 41
  tolak('3302123510050012', '2005-10-28', 'L', 'b');
  tolak('3302129910050012', '2005-10-28', 'P', 'b');
});

test('REQ-D04 (c): batas bulan 01 dan 12 diterima', () => {
  terima('3302122801050012', '2005-01-28', 'L');
  terima('3302122812050012', '2005-12-28', 'L');
  tolak('3302122899050012', '2005-10-28', 'L', 'c');
});

test('REQ-D04 (d): kasus valid lain (tahun 2000, 29 Feb, perempuan tanggal 31)', () => {
  terima('3302121506000012', '2000-06-15', 'L'); // YY = 00
  terima('3302122902040012', '2004-02-29', 'L'); // kabisat
  terima('3302126902040012', '2004-02-29', 'P');
  terima('3302127112990012', '1999-12-31', 'P');
});

test('REQ-D04 (d): bulan, jenis kelamin, atau tanggal lahir tak sah → ditolak', () => {
  tolak('3302122809050012', '2005-10-28', 'L', 'd'); // bulan beda
  tolak('3302126810050012', '2005-10-29', 'P', 'd'); // perempuan, tanggal beda 1 hari
  tolak('3302122810050012', '2005-10-28', 'X', 'd'); // jenis kelamin tidak dikenal
  tolak('3302122810050012', '2005-10-28', '', 'd');
  tolak('3302123102050012', '2005-02-31', 'L', 'd'); // 31 Feb tidak ada
  tolak('3302122810050012', '28-10-2005', 'L', 'd'); // format tanggal salah
});

test('REQ-D04 (e): semua angka sama ditolak untuk tiap digit; 0001 di akhir diterima', () => {
  for (const d of '0123456789') tolak(d.repeat(16), '2011-11-11', 'L', 'e');
  tolak('3302126810050000', '2005-10-28', 'P', 'e');
  terima('3302122810050001', '2005-10-28', 'L');
  terima('3302122810051000', '2005-10-28', 'L'); // 0 di depan nomor urut tidak masalah
});

test('REQ-D04 (e) diperiksa sebelum (b)–(d): 0000 di akhir tetap ditolak sebagai pola', () => {
  tolak('3302123210050000', '2005-10-28', 'L', 'e');
});

test('REQ-D04 (f): tanpa kode desa tidak ada peringatan; kecamatan sama tanpa peringatan', () => {
  assert.deepEqual(terima('3374122810050012', '2005-10-28', 'L', null).peringatan, []);
  assert.deepEqual(terima('3302122810050012', '2005-10-28', 'L', '330212').peringatan, []);
  assert.deepEqual(terima('3302132810050012', '2005-10-28', 'L', '330212').peringatan, ['WILAYAH_BERBEDA']);
});

test('NIK samaran: 4 digit depan + 8 x + 4 digit belakang', () => {
  assert.equal(a.samarkanNik('3302122810050012'), '3302xxxxxxxx0012');
});

test('PIN lemah dan nomor WA', () => {
  assert.equal(a.pinLemah('111111'), true);
  assert.equal(a.pinLemah('123456'), true);
  assert.equal(a.pinLemah('654321'), true);
  assert.equal(a.pinLemah('604281'), false);
  assert.equal(a.normalisasiWa('+62 812-3456-7890'), '081234567890');
  assert.equal(a.normalisasiWa('12345'), null);
});
