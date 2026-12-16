// Dashboard pilih kelas (UC-01 "Lihat daftar kelas", matriks G1 5.3) dengan MariaDB sungguhan.
// Tidak ada halaman silabus atau deskripsi kelas (di luar G1/G2); topik sesi tetap di keterangan (E-04).
// Data contoh tanpa kunci NIK: 1 Menjahit Dasar, 2 Servis Ponsel (DIBUKA), 3 Budidaya Lele Bioflok (DIBUKA),
// 4 Desain Grafis dengan HP (KUOTA_PENUH).
const test = require('node:test');
const assert = require('node:assert/strict');
const { adaDb, cfgUji, siapkanDb, jalankan, api, isian, SANDI_UJI } = require('./bantu');
const { isiContoh, KELAS, KELAS_DASHBOARD } = require('../db/isi');

const JAM = new Date('2026-12-12T03:00:00.000Z');

test('dashboard pilih kelas (integrasi MariaDB)', { skip: !adaDb && 'DB_PASSWORD/DB_MIGRASI_PASSWORD belum diisi di .env' }, async (t) => {
  const db = await siapkanDb();
  const cfg = cfgUji();
  const srv = await jalankan(db.poolApp, cfg, () => JAM);
  t.after(async () => { await srv.tutup(); await db.tutup(); });
  const satu = async (sql, p = []) => (await db.poolMigrasi.query(sql, p))[0];
  const idKelas = async (nama) => (await satu('SELECT kelas_id FROM kelas_pelatihan WHERE nama_kelas = ?', [nama])).kelas_id;

  await t.test('data contoh: setiap kelas terjadwal punya topik 10 sesi; kolom deskripsi sudah dihapus', async () => {
    for (const k of [...KELAS, ...KELAS_DASHBOARD]) {
      assert.equal(k.topik.length, 10, k.nama);
      assert.equal(k.deskripsi, undefined, k.nama);
      const r = await satu(`SELECT COUNT(s.sesi_id) n, SUM(s.keterangan IS NOT NULL) bertopik
        FROM kelas_pelatihan k JOIN sesi_pelatihan s ON s.kelas_id = k.kelas_id WHERE k.nama_kelas = ? GROUP BY k.kelas_id`, [k.nama]);
      assert.equal(Number(r.n), 10);
      assert.equal(Number(r.bertopik), 10);
    }
    const kolom = await db.poolMigrasi.query("SHOW COLUMNS FROM kelas_pelatihan LIKE 'deskripsi'");
    assert.equal(kolom.length, 0);
  });

  await t.test('kartu: kelas DIBUKA dengan "Daftar sekarang" tanpa silabus; kelas penuh tampil dengan tombol nonaktif', async () => {
    const h = await api(srv.url, '/kelas');
    assert.equal(h.status, 200);
    const lele = await idKelas('Budidaya Lele Bioflok');
    const desain = await idKelas('Desain Grafis dengan HP');
    for (const nama of ['Menjahit Dasar', 'Servis Ponsel', 'Budidaya Lele Bioflok', 'Desain Grafis dengan HP']) assert.ok(h.teks.includes(nama), nama);
    assert.doesNotMatch(h.teks, /href="\/kelas\/\d+"|Lihat silabus/);
    for (const id of [1, 2, lele]) assert.ok(h.teks.includes(`href="/pendaftaran?kelas=${id}"`), `daftar ${id}`);
    assert.ok(!h.teks.includes(`href="/pendaftaran?kelas=${desain}"`), 'kelas penuh tidak punya tautan daftar');
    assert.match(h.teks, /<button class="btn btn-filled[^"]*"\s+type="button"\s+disabled\s*>\s*<span\s*>Kuota penuh<\/span>/);
    assert.match(h.teks, /3 kelas masih menerima pendaftar · 1 kelas sudah penuh/);
    assert.match(h.teks, /Instruktur Yuliani Kartika/);
    assert.match(h.teks, /10 sesi · 40 JP/);
  });

  await t.test('kartu: sisa tempat = kuota − DISETUJUI', async () => {
    const r = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: isian({ kelas_id: 2 }) });
    assert.equal(r.status, 201);
    await db.poolMigrasi.query("UPDATE pendaftaran SET status_pendaftaran = 'DISETUJUI' WHERE pendaftaran_id = ?", [r.json.data.pendaftaran_id]);
    const h = await api(srv.url, '/kelas');
    assert.match(h.teks, /Servis Ponsel[\s\S]*?<strong[^>]*>19<\/strong> <span[^>]*>tempat tersisa/);
  });

  await t.test('alamat silabus lama /kelas/:id sudah tidak ada → 404', async () => {
    for (const jalur of ['/kelas/1', '/kelas/abc']) {
      const r = await api(srv.url, jalur);
      assert.equal(r.status, 404, jalur);
    }
  });

  await t.test('"Daftar sekarang" membuka formulir dengan kelas terpilih; kelas penuh atau asal → kelas DIBUKA pertama', async () => {
    const lele = await idKelas('Budidaya Lele Bioflok');
    const desain = await idKelas('Desain Grafis dengan HP');
    const pilih = (teks) => (teks.match(/<option value="(\d+)"\s*(?:disabled)?\s*selected/) || [])[1];
    assert.equal(pilih((await api(srv.url, `/pendaftaran?kelas=${lele}`)).teks), String(lele));
    assert.equal(pilih((await api(srv.url, `/pendaftaran?kelas=${desain}`)).teks), '1');
    assert.equal(pilih((await api(srv.url, '/pendaftaran?kelas=x')).teks), '1');
    const f = await api(srv.url, `/pendaftaran?kelas=${lele}`);
    assert.ok(f.teks.includes('href="/kelas"'), 'tombol kembali ke dashboard');
    assert.ok(!f.teks.includes(`href="/kelas/${lele}"`), 'tanpa tautan silabus');
  });

  await t.test('staf yang masuk tetap bisa membuka dashboard (dengan navigasi perannya)', async () => {
    const m = await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username: 'selektor', sandi: SANDI_UJI } });
    const h = await api(srv.url, '/kelas', { cookie: m.cookie });
    assert.equal(h.status, 200);
    assert.match(h.teks, /nav-rail/);
  });

  await t.test('db:isi ulang mengisi topik sesi yang masih kosong tanpa menggandakan kelas', async () => {
    await db.poolMigrasi.query('UPDATE sesi_pelatihan SET keterangan = NULL WHERE kelas_id = 1');
    await isiContoh(db.poolMigrasi, { sandi: SANDI_UJI });
    assert.equal(Number((await satu('SELECT SUM(keterangan IS NOT NULL) n FROM sesi_pelatihan WHERE kelas_id = 1')).n), 10);
    assert.equal(Number((await satu("SELECT COUNT(*) n FROM kelas_pelatihan WHERE nama_kelas = 'Budidaya Lele Bioflok'")).n), 1);
  });
});
