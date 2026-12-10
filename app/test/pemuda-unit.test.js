// Uji unit tanpa basis data: bentuk kode peserta (REQ-F06), penghitung login gagal, dan PDF surat (REQ-D06).
const test = require('node:test');
const assert = require('node:assert/strict');
const { bacaKode } = require('../services/pemuda');
const { BatasGagal } = require('../lib/batas-masuk');
const { buatPdfSurat, namaBerkas, PENAFIAN } = require('../lib/surat-pdf');
const { teksPdf } = require('./bantu');

test('REQ-F06: kode peserta dibaca longgar (huruf kecil, tanpa DM-, spasi) tetapi bentuk salah ditolak', () => {
  for (const isian of ['DM-7K3Q9P', 'dm-7k3q9p', ' DM 7K3Q9P ', 'DM7K3Q9P', '7k3q9p']) assert.equal(bacaKode(isian), 'DM-7K3Q9P', isian);
  for (const isian of ['DM-7K3Q9', 'DM-7K3Q9PX', 'XX-7K3Q9P', 'DM-7K3Q9!', '', null, 123]) assert.equal(bacaKode(isian), null, String(isian));
});

test('REQ-F06 (3): 5 gagal dalam 15 menit → terkunci; gagal lama kedaluwarsa; berhasil mengosongkan hitungan', () => {
  const b = new BatasGagal({ maks: 5, jendelaMs: 15 * 60 * 1000 });
  const t0 = 1_000_000;
  for (let i = 0; i < 4; i += 1) b.catatGagal('DM-AAAAAA', t0 + i);
  assert.equal(b.terkunci('DM-AAAAAA', t0 + 10), false);
  b.catatGagal('DM-AAAAAA', t0 + 10);
  assert.equal(b.terkunci('DM-AAAAAA', t0 + 11), true);
  assert.equal(b.terkunci('DM-BBBBBB', t0 + 11), false, 'kode lain tidak ikut terkunci');
  assert.equal(b.terkunci('DM-AAAAAA', t0 + 15 * 60 * 1000 + 11), false, 'terbuka lagi setelah 15 menit');
  b.catatGagal('DM-CCCCCC', t0);
  b.berhasil('DM-CCCCCC');
  assert.equal(b.gagal.has('DM-CCCCCC'), false);
});

test('REQ-D06 (3): PDF bernama "Surat Keterangan Hasil Pelatihan", memuat penafian, tanpa kata sertifikat lain', async () => {
  const pdf = await buatPdfSurat({
    nomor: 'SKHP/DM/2026/0007', tanggalTerbit: '2026-12-10', desa: 'Desa Sukamaju',
    peserta: { nama: 'Dian Puspita', dusunRw: 'Dusun III / RW 05' },
    kelas: { nama: 'Roasting Kopi Lokal', jenis: 'Tata boga', mulai: '2026-11-10', selesai: '2026-12-07' },
    jpSesi: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4], totalJp: 40, hadir: 10, nilai: '88.50',
    disahkan: { pada: '2026-12-10', oleh: 'Rahmat Hidayat' },
  });
  const teks = teksPdf(pdf).replace(/\s+/g, ' ');
  assert.match(teks, /SURAT KETERANGAN HASIL PELATIHAN/);
  assert.match(teks, /Nomor registrasi: SKHP\/DM\/2026\/0007/);
  assert.match(teks, /40 JP/);
  assert.ok(teks.includes(PENAFIAN));
  assert.equal((teks.match(/sertifikat/gi) || []).length, 1);
  assert.equal(namaBerkas('SKHP/DM/2026/0007'), 'Surat-Keterangan-Hasil-Pelatihan-SKHP-DM-2026-0007.pdf');
});
