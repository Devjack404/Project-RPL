// Uji unit aturan nilai (REQ-F04) dan tabel keputusan kelulusan (REQ-D02, PSPEC P-3.3).
const test = require('node:test');
const assert = require('node:assert/strict');
const { bacaNilai, tentukanStatus, alasanBelum } = require('../lib/kelulusan');

test('REQ-F04 (1): nilai 0,00–100,00 dengan paling banyak dua desimal diterima', () => {
  for (const [isian, harap] of [
    ['0', '0.00'], ['100', '100.00'], ['100.00', '100.00'], ['74.9', '74.90'], ['74,90', '74.90'], [' 75 ', '75.00'],
    ['74.99', '74.99'], [75, '75.00'], [74.9, '74.90'], [0.5, '0.50'],
  ]) {
    const r = bacaNilai(isian);
    assert.equal(r.ok, true, `${JSON.stringify(isian)} harus diterima`);
    assert.equal(r.nilai, harap);
  }
});

test('REQ-F04 (1): nilai di luar 0–100 atau lebih dari dua desimal ditolak', () => {
  for (const isian of ['100.01', '101', '-1', '-0.5', '74.999', '74,905', 74.999, '1e2', 'abc', '', ' ', '7 5', '75.', '.5', null, undefined, NaN, Infinity, {}, []]) {
    assert.equal(bacaNilai(isian).ok, false, `${JSON.stringify(isian)} harus ditolak`);
  }
  assert.match(bacaNilai('100.01').pesan, /0 dan 100/);
  assert.match(bacaNilai('74.999').pesan, /dua angka di belakang koma/);
});

test('REQ-D02 (1): batas 75,00 tanpa pembulatan dan batas 8 HADIR', () => {
  const lengkap = (hadir, nilai) => tentukanStatus({ sesiTercatat: 10, hadir, nilai });
  assert.equal(lengkap(8, '75.00'), 'LULUS');
  assert.equal(lengkap(8, '74.99'), 'TIDAK_LULUS');
  assert.equal(lengkap(8, '74.90'), 'TIDAK_LULUS'); // TC-002
  assert.equal(lengkap(7, '90.00'), 'TIDAK_LULUS');
  assert.equal(lengkap(7, '100.00'), 'TIDAK_LULUS');
  assert.equal(lengkap(10, '100.00'), 'LULUS');
  assert.equal(lengkap(10, '0.00'), 'TIDAK_LULUS');
  assert.equal(lengkap(0, '75.00'), 'TIDAK_LULUS');
});

test('REQ-D02 (3): data belum lengkap → BELUM_DAPAT_DIEVALUASI, dengan alasan yang terbaca', () => {
  assert.equal(tentukanStatus({ sesiTercatat: 9, hadir: 9, nilai: '90.00' }), 'BELUM_DAPAT_DIEVALUASI');
  assert.equal(tentukanStatus({ sesiTercatat: 10, hadir: 10, nilai: null }), 'BELUM_DAPAT_DIEVALUASI');
  assert.equal(tentukanStatus({ sesiTercatat: 0, hadir: 0, nilai: null }), 'BELUM_DAPAT_DIEVALUASI');
  assert.equal(alasanBelum({ sesiTercatat: 9, nilai: '90.00' }), 'Presensi baru 9 dari 10 sesi');
  assert.equal(alasanBelum({ sesiTercatat: 10, nilai: null }), 'Nilai belum diisi');
  assert.equal(alasanBelum({ sesiTercatat: 3, nilai: null }), 'Presensi baru 3 dari 10 sesi · Nilai belum diisi');
});
