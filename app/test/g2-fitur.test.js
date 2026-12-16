// Uji fitur yang diselaraskan dengan G2 / dilengkapi dari G1 dengan MariaDB sungguhan:
// - nama rute G2 Gambar 6.3 untuk masuk (masuk-staf, masuk-peserta); nama lama sudah dihapus;
// - REQ-F08 mengundurkan diri (UC-10, status MENGUNDURKAN_DIRI, G2 Gambar 6.10);
// - REQ-F10 peringatan peserta diterima < 20 (hanya peringatan, tidak memblokir);
// - REQ-F07 laporan ringkas kegiatan (UC-09, P-4), tanpa NIK.
const test = require('node:test');
const assert = require('node:assert/strict');
const { adaDb, cfgUji, siapkanDb, jalankan, api, isian, SANDI_UJI } = require('./bantu');
const { perluPeringatanPeserta, AMBANG_PESERTA } = require('../lib/kelas');

const JAM = new Date('2026-12-14T03:00:00.000Z');

test('REQ-F10 unit: peringatan hanya untuk kelas DIBUKA/KUOTA_PENUH dengan peserta diterima < 20', () => {
  assert.equal(AMBANG_PESERTA, 20);
  assert.equal(perluPeringatanPeserta('DIBUKA', 0), true);
  assert.equal(perluPeringatanPeserta('KUOTA_PENUH', 19), true);
  assert.equal(perluPeringatanPeserta('DIBUKA', 20), false);
  for (const st of ['DRAF', 'BERJALAN', 'SELESAI']) assert.equal(perluPeringatanPeserta(st, 3), false, st);
});

test('fitur G2: rute masuk, mengundurkan diri, peringatan < 20, laporan (integrasi MariaDB)', { skip: !adaDb && 'DB_PASSWORD/DB_MIGRASI_PASSWORD belum diisi di .env' }, async (t) => {
  const db = await siapkanDb();
  const cfg = cfgUji();
  const srv = await jalankan(db.poolApp, cfg, () => JAM);
  t.after(async () => { await srv.tutup(); await db.tutup(); });
  const q = (sql, p = []) => db.poolMigrasi.query(sql, p);

  const masukStaf = async (username, jalur = '/api/v1/auth/masuk-staf') =>
    api(srv.url, jalur, { method: 'POST', body: { username, sandi: SANDI_UJI } });
  const daftar = async (ubah) => {
    const r = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: isian(ubah) });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    return { id: r.json.data.pendaftaran_id, kode: r.json.data.kode_peserta };
  };
  const masukPemuda = async (kode, jalur = '/api/v1/auth/masuk-peserta') =>
    api(srv.url, jalur, { method: 'POST', body: { kode_peserta: kode, pin: '604281' } });

  let pengurus; let selektor;

  await t.test('G2 6.3: hanya POST /auth/masuk-staf dan /auth/masuk-peserta; nama lama 404', async () => {
    const a = await masukStaf('pengurus');
    assert.equal(a.status, 200, JSON.stringify(a.json));
    pengurus = a.cookie;
    const b = await masukStaf('selektor');
    assert.equal(b.status, 200);
    selektor = b.cookie;
    const p = await daftar({ kelas_id: 1, nama: 'Dimas Saputra' });
    assert.equal((await masukPemuda(p.kode)).status, 200);

    // Alias lama tidak lagi diterima: satu jalan masuk untuk tiap jenis pengguna.
    const lamaStaf = await masukStaf('selektor', '/api/v1/auth/masuk');
    assert.equal(lamaStaf.status, 404);
    assert.equal(lamaStaf.json.error.code, 'ERR_NOT_FOUND');
    assert.equal((await masukPemuda(p.kode, '/api/v1/auth/pemuda/masuk')).status, 404);

    // Jalur tidak saling menerima kredensial pihak lain.
    assert.equal((await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { kode_peserta: p.kode, pin: '604281' } })).status, 400);
    assert.equal((await api(srv.url, '/api/v1/auth/masuk-peserta', { method: 'POST', body: { username: 'selektor', sandi: SANDI_UJI } })).status, 400);
  });

  await t.test('REQ-F08: Pemuda mengundurkan diri dari pendaftaran DIAJUKAN atau DISETUJUI; tercatat di audit', async () => {
    const satu = await daftar({ kelas_id: 1, nama: 'Sinta Maharani' });
    const dua = await daftar({ kelas_id: 1, nama: 'Joko Susilo' });
    const c1 = (await masukPemuda(satu.kode)).cookie;
    const c2 = (await masukPemuda(dua.kode)).cookie;
    const mundur = (id, cookie, body = {}) => api(srv.url, `/api/v1/pendaftaran/${id}/pengunduran-diri`, { method: 'POST', body, cookie });

    const st = await api(srv.url, '/pemuda/status', { cookie: c1 });
    assert.match(st.teks, new RegExp(`data-mundur="${satu.id}"`));

    // Hanya pemilik; tanpa login 401; staf bukan Pemuda.
    for (const id of [dua.id, 999999, 'abc']) {
      const r = await mundur(id, c1);
      assert.equal(r.status, 403, String(id));
      assert.equal(r.json.error.code, 'ERR_FORBIDDEN_OWNER');
    }
    assert.equal((await mundur(satu.id)).status, 401);
    assert.equal((await mundur(satu.id, pengurus)).status, 401);
    const nik = await mundur(satu.id, c1, { alasan: 'NIK saya 3302124509050001' });
    assert.equal(nik.status, 400);
    assert.equal(nik.json.error.field, 'alasan');

    const r = await mundur(satu.id, c1, { alasan: 'Diterima kerja di luar kota' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.data, { pendaftaran_id: satu.id, status_sebelum: 'DIAJUKAN', status_pendaftaran: 'MENGUNDURKAN_DIRI' });
    const ulang = await mundur(satu.id, c1);
    assert.equal(ulang.status, 409);
    assert.equal(ulang.json.error.code, 'ERR_INVALID_TRANSITION');
    const [log] = await q("SELECT * FROM audit_log WHERE aksi = 'UNDURKAN_DIRI' AND entitas_id = ?", [satu.id]);
    assert.deepEqual([log.aktor, log.pengguna_id, log.entitas, log.nilai_sebelum, log.nilai_sesudah, log.alasan],
      ['PESERTA', null, 'PENDAFTARAN', 'DIAJUKAN', 'MENGUNDURKAN_DIRI', 'Diterima kerja di luar kota']);
    const setelah = await api(srv.url, '/pemuda/status', { cookie: c1 });
    assert.match(setelah.teks, /Mengundurkan diri/);
    assert.doesNotMatch(setelah.teks, new RegExp(`data-mundur="${satu.id}"`));

    // DISETUJUI juga boleh; hasil yang sudah disahkan tidak boleh ditinggalkan.
    assert.equal((await api(srv.url, `/api/v1/seleksi/${dua.id}`, { method: 'PATCH', body: { keputusan: 'SETUJUI' }, cookie: selektor })).status, 200);
    await q(`INSERT INTO evaluasi_praktik (pendaftaran_id, instruktur_id, nilai_praktik, dinilai_pada, status_kelulusan, disahkan_oleh, disahkan_pada)
             VALUES (?, ?, 80, '2026-12-14 03:00:00', 'LULUS', ?, '2026-12-14 03:00:00')`, [dua.id, db.staf.instruktur, db.staf.pengurus]);
    const sah = await mundur(dua.id, c2);
    assert.equal(sah.status, 409);
    assert.equal(sah.json.error.code, 'ERR_RESULT_APPROVED');
    await q('DELETE FROM evaluasi_praktik WHERE pendaftaran_id = ?', [dua.id]);
    const ok = await mundur(dua.id, c2);
    assert.equal(ok.status, 200);
    assert.equal(ok.json.data.status_sebelum, 'DISETUJUI');
    const audit = await api(srv.url, '/pengurus/audit?jenis=pendaftaran', { cookie: pengurus });
    assert.match(audit.teks, /Mengundurkan diri/);
  });

  await t.test('REQ-F10: peringatan peserta < 20 di antrean dan kelola kelas; tidak memblokir seleksi', async () => {
    const a = await api(srv.url, '/selektor/antrean?kelas=1', { cookie: selektor });
    assert.equal(a.status, 200);
    assert.match(a.teks, /x-show="cekPeringatan &amp;&amp; terisi &lt; ambang"\s*data-peringatan-peserta|x-show="cekPeringatan && terisi < ambang"\s*data-peringatan-peserta/);
    assert.match(a.teks, /kurang dari 20 per angkatan/);
    const k = await api(srv.url, '/pengurus/kelas/1', { cookie: pengurus });
    assert.match(k.teks, /data-peringatan-peserta/);
    assert.match(k.teks, /Peserta diterima baru \d+, kurang dari 20 per angkatan/);

    await q("UPDATE kelas_pelatihan SET status_kelas = 'BERJALAN' WHERE kelas_id = 1");
    const jalan = await api(srv.url, '/pengurus/kelas/1', { cookie: pengurus });
    assert.doesNotMatch(jalan.teks, /data-peringatan-peserta/);
    await q("UPDATE kelas_pelatihan SET status_kelas = 'DIBUKA' WHERE kelas_id = 1");
  });

  await t.test('REQ-F07: laporan ringkas per kelas untuk Pengurus inti; angka sesuai data; tanpa NIK', async () => {
    const p = [];
    for (const nama of ['Ani Lestari', 'Budi Hartono', 'Citra Dewi', 'Dedi Kurnia']) p.push(await daftar({ kelas_id: 2, nama }));
    const [setuju, tolak, mundur] = p;
    assert.equal((await api(srv.url, `/api/v1/seleksi/${setuju.id}`, { method: 'PATCH', body: { keputusan: 'SETUJUI' }, cookie: selektor })).status, 200);
    assert.equal((await api(srv.url, `/api/v1/seleksi/${tolak.id}`, { method: 'PATCH', cookie: selektor,
      body: { keputusan: 'TOLAK', alasan_penolakan: 'Jadwal bentrok dengan pekerjaan pendaftar' } })).status, 200);
    const cm = (await masukPemuda(mundur.kode)).cookie;
    assert.equal((await api(srv.url, `/api/v1/pendaftaran/${mundur.id}/pengunduran-diri`, { method: 'POST', body: {}, cookie: cm })).status, 200);
    const sesi = (await q('SELECT sesi_id FROM sesi_pelatihan WHERE kelas_id = 2 ORDER BY nomor_sesi')).map((s) => s.sesi_id);
    for (let i = 0; i < 10; i += 1) {
      await q(`INSERT INTO presensi (pendaftaran_id, sesi_id, status_hadir, dicatat_oleh, dicatat_pada, sync_key)
               VALUES (?, ?, ?, ?, '2026-12-14 03:00:00', ?)`, [setuju.id, sesi[i], i < 8 ? 'HADIR' : 'IZIN', db.staf.instruktur2 || db.staf.instruktur, `LAP-${i}`]);
    }
    await q(`INSERT INTO evaluasi_praktik (pendaftaran_id, instruktur_id, nilai_praktik, dinilai_pada, status_kelulusan, disahkan_oleh, disahkan_pada)
             VALUES (?, ?, 80, '2026-12-14 03:00:00', 'LULUS', ?, '2026-12-14 03:00:00')`, [setuju.id, db.staf.instruktur, db.staf.pengurus]);

    assert.equal((await api(srv.url, '/pengurus/laporan', { cookie: selektor })).status, 403);
    const h = await api(srv.url, '/pengurus/laporan?kelas=2', { cookie: pengurus });
    assert.equal(h.status, 200);
    assert.match(h.teks, /Servis Ponsel/);
    const angka = (nama) => (new RegExp(`data-stat="${nama}">([^<]+)`).exec(h.teks) || [])[1].trim();
    assert.equal(angka('pendaftar'), '4');
    assert.equal(angka('disetujui'), '1');
    assert.equal(angka('ditolak'), '1');
    assert.equal(angka('mundur'), '1');
    assert.equal(angka('kehadiran'), '80%');
    assert.equal(angka('lulus'), '1');
    assert.equal(angka('tidak-lulus'), '0');
    assert.equal(angka('belum-sah'), '0');
    assert.match(h.teks, /1 pendaftaran masih menunggu seleksi/);
    assert.doesNotMatch(h.teks, /\d{16}/);
    for (const n of await q('SELECT nik_samaran FROM peserta')) assert.ok(!h.teks.includes(n.nik_samaran));
    // Kelas asal / tidak ada → kelas terbaru pertama, bukan galat.
    assert.equal((await api(srv.url, '/pengurus/laporan?kelas=abc', { cookie: pengurus })).status, 200);
  });
});
