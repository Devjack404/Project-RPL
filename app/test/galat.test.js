// Uji halaman galat M3 (12 Des 2026): 404 untuk semua alamat tidak dikenal (termasuk /komponen),
// 403 "Kamu tidak punya akses", tombol kembali sesuai peran, kerangka rail untuk yang sudah masuk,
// dan tidak ada jejak galat atau path server di halaman.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { adaDb, cfgUji, siapkanDb, jalankan, api, isian, SANDI_UJI } = require('./bantu');
const { buatApp } = require('../app');

/** Halaman galat utuh: HTML, kode benar, tanpa jejak galat / path server / nama berkas. */
function cekHalaman(r, kode, { judul, kembali, rail }) {
  assert.equal(r.status, kode);
  assert.match(r.headers.get('content-type'), /^text\/html/);
  assert.match(r.teks, new RegExp(`data-galat="${kode}"`));
  if (judul) assert.match(r.teks, judul);
  if (kembali) assert.match(r.teks, new RegExp(`class="btn btn-filled[^"]*"\\s+href="${kembali.replace(/[/?]/g, '\\$&')}"`));
  assert.equal(r.teks.includes('class="nav-rail"'), rail, rail ? 'staf/Pemuda memakai rail' : 'tamu tanpa rail');
  assert.doesNotMatch(r.teks, /\bat .+\(.+:\d+:\d+\)|node_modules|\.js:\d+|Error:|ECONN|stack/);
  assert.ok(!r.teks.includes(path.resolve(__dirname, '..')), 'path server tidak bocor');
}

test('500 di halaman: halaman galat M3 tanpa jejak galat atau path server (tanpa basis data)', async (t) => {
  const pool = { query: () => Promise.reject(new Error(`ECONNREFUSED ${__dirname}/rahasia.js:12:3`)) };
  const app = buatApp({ pool, cfg: cfgUji(), log: { error() {} } });
  const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const url = `http://127.0.0.1:${server.address().port}`;

  const r = await api(url, '/kelas');
  cekHalaman(r, 500, { judul: /Terjadi kesalahan/, kembali: '/kelas', rail: false });
  assert.ok(!r.teks.includes('rahasia'));

  // Alamat tidak dikenal tetap 404 M3 walau basis data mati; API tetap JSON.
  cekHalaman(await api(url, '/komponen'), 404, { judul: /Halaman tidak ditemukan/, kembali: '/kelas', rail: false });
  const a = await api(url, '/api/v1/tidak-ada');
  assert.equal(a.status, 404);
  assert.equal(a.json.error.code, 'ERR_NOT_FOUND');
});

test('halaman 404 dan 403 per peran (integrasi MariaDB)', { skip: !adaDb && 'DB_PASSWORD/DB_MIGRASI_PASSWORD belum diisi di .env' }, async (t) => {
  const db = await siapkanDb();
  const cfg = cfgUji();
  const srv = await jalankan(db.poolApp, cfg, () => new Date('2026-12-11T07:00:00.000Z'));
  t.after(async () => { await srv.tutup(); await db.tutup(); fs.rmSync(cfg.suratDir, { recursive: true, force: true }); });

  const masukStaf = async (username) => (await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username, sandi: SANDI_UJI } })).cookie;
  const staf = { selektor: await masukStaf('selektor'), instruktur: await masukStaf('instruktur'), pengurus: await masukStaf('pengurus') };

  // Dua Pemuda: A masuk; pendaftaran B dipakai untuk uji "data orang lain".
  const daftarA = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: isian({ nama: 'Ayu Lestari', jenis_kelamin: 'P', tanggal_lahir: '2004-02-11' }) });
  const daftarB = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: isian({ nama: 'Bayu Pratama' }) });
  assert.equal(daftarA.status, 201, JSON.stringify(daftarA.json));
  assert.equal(daftarB.status, 201, JSON.stringify(daftarB.json));
  const pemuda = (await api(srv.url, '/api/v1/auth/masuk-peserta', { method: 'POST', body: { kode_peserta: daftarA.json.data.kode_peserta, pin: '604281' } })).cookie;
  assert.ok(pemuda);
  const idB = daftarB.json.data.pendaftaran_id;
  assert.ok(idB, 'pendaftaran_id B ada di jawaban');

  const ALAMAT_ASING = ['/komponen', '/prototipe', '/tidak-ada', '/selektor/tidak-ada', '/a/b/c?x=1', '/css/tidak-ada.css', '/kelas/1/lain'];

  await t.test('tamu: semua alamat tidak dikenal → 404 M3, tampilan polos, tombol ke /kelas', async () => {
    for (const jalur of ALAMAT_ASING) cekHalaman(await api(srv.url, jalur), 404, { judul: /Halaman tidak ditemukan/, kembali: '/kelas', rail: false });
    const post = await fetch(srv.url + '/tidak-ada', { method: 'POST', redirect: 'manual' });
    assert.equal(post.status, 404);
    assert.match(await post.text(), /Halaman tidak ditemukan/);
    // Halaman silabus /kelas/:id sudah dihapus (di luar G1/G2): alamatnya kini 404 biasa.
    cekHalaman(await api(srv.url, '/kelas/999999'), 404, { judul: /Halaman tidak ditemukan/, kembali: '/kelas', rail: false });
  });

  await t.test('staf: 404 dengan rail perannya, tombol ke halaman awal peran', async () => {
    const harap = { selektor: '/selektor/antrean', instruktur: '/instruktur/presensi', pengurus: '/selektor/antrean' };
    for (const [peran, beranda] of Object.entries(harap)) {
      const r = await api(srv.url, '/komponen', { cookie: staf[peran] });
      cekHalaman(r, 404, { judul: /Halaman tidak ditemukan/, kembali: beranda, rail: true });
      assert.match(r.teks, /action="\/keluar"/);
    }
    cekHalaman(await api(srv.url, '/selektor/antrean/999999', { cookie: staf.selektor }), 404,
      { judul: /Pendaftaran tidak ditemukan/, kembali: '/selektor/antrean', rail: true });
    cekHalaman(await api(srv.url, '/selektor/peserta/999999', { cookie: staf.selektor }), 404,
      { judul: /Peserta tidak ditemukan/, kembali: '/selektor/peserta', rail: true });
  });

  await t.test('Pemuda: 404 dengan rail Pemuda, tombol ke /pemuda/status', async () => {
    const r = await api(srv.url, '/komponen', { cookie: pemuda });
    cekHalaman(r, 404, { judul: /Halaman tidak ditemukan/, kembali: '/pemuda/status', rail: true });
    assert.match(r.teks, /href="\/pemuda\/status#kehadiran"/);
  });

  await t.test('403 peran salah: "Kamu tidak punya akses", rail peran sendiri, tombol ke halaman awal', async () => {
    const kasus = [
      ['instruktur', '/selektor/antrean', '/instruktur/presensi'],
      ['instruktur', '/selektor/peserta', '/instruktur/presensi'],
      ['selektor', '/instruktur/presensi', '/selektor/antrean'],
      ['selektor', '/pengurus/kelulusan', '/selektor/antrean'],
      ['pengurus', '/instruktur/nilai', '/selektor/antrean'],
    ];
    for (const [peran, jalur, beranda] of kasus) {
      const r = await api(srv.url, jalur, { cookie: staf[peran] });
      cekHalaman(r, 403, { judul: /Kamu tidak punya akses/, kembali: beranda, rail: true });
    }
  });

  await t.test('403 Pemuda: surat orang lain dan nomor yang tidak ada dijawab sama persis (tidak membocorkan data ada)', async () => {
    const lain = await api(srv.url, `/pemuda/surat/${idB}`, { cookie: pemuda });
    const kosong = await api(srv.url, '/pemuda/surat/999999', { cookie: pemuda });
    cekHalaman(lain, 403, { judul: /Kamu tidak punya akses/, kembali: '/pemuda/status', rail: true });
    assert.equal(kosong.status, 403);
    assert.equal(lain.teks, kosong.teks);
    assert.ok(!lain.teks.includes('Bayu'));
  });

  await t.test('API tetap JSON untuk alamat tidak dikenal', async () => {
    const r = await api(srv.url, '/api/v1/komponen');
    assert.equal(r.status, 404);
    assert.equal(r.json.error.code, 'ERR_NOT_FOUND');
  });
});
