// Uji integrasi presensi (REQ-F03, REQ-N01, REQ-N02, REQ-D05) dengan MariaDB sungguhan.
// TC-003: 30 presensi offline terkirim tanpa dobel, termasuk paket yang sama terkirim dua kali / bersamaan.
const test = require('node:test');
const assert = require('node:assert/strict');
const { adaDb, cfgUji, siapkanDb, jalankan, api, isian, SANDI_UJI } = require('./bantu');

// 20 Jan 2027 12.00 WIB: sesi 1–5 Menjahit Dasar (5, 7, 12, 14, 19 Jan) sudah dimulai; sesi 6 (21 Jan) belum.
const JAM = new Date('2027-01-20T05:00:00.000Z');

test('presensi (integrasi MariaDB)', { skip: !adaDb && 'DB_PASSWORD/DB_MIGRASI_PASSWORD belum diisi di .env' }, async (t) => {
  const db = await siapkanDb();
  const cfg = cfgUji();
  const srv = await jalankan(db.poolApp, cfg, () => JAM);
  t.after(async () => { await srv.tutup(); await db.tutup(); });

  const masuk = async (username) => (await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username, sandi: SANDI_UJI } })).cookie;
  const satu = async (sql, p = []) => (await db.poolMigrasi.query(sql, p))[0];
  const hitung = async (sql, p = []) => Number((await satu(sql, p)).n);
  const kirim = (body, cookie) => api(srv.url, '/api/v1/presensi/batch-sync', { method: 'POST', body, cookie });

  const selektor = await masuk('selektor');
  const instruktur = await masuk('instruktur'); // mengampu kelas 1
  const instruktur2 = await masuk('instruktur2'); // mengampu kelas 2

  // 31 pendaftar di kelas 1, 30 disetujui (ke-31 ditolak otomatis), lalu kelas dimulai (BERJALAN).
  const ids = [];
  for (let i = 0; i < 31; i += 1) {
    const r = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: isian({ kelas_id: 1, nama: `Peserta ${String(i + 1).padStart(2, '0')}` }) });
    assert.equal(r.status, 201);
    ids.push(r.json.data.pendaftaran_id);
  }
  for (const id of ids.slice(0, 30)) {
    assert.equal((await api(srv.url, `/api/v1/seleksi/${id}`, { method: 'PATCH', body: { keputusan: 'SETUJUI' }, cookie: selektor })).status, 200);
  }
  const ditolakId = ids[30];
  const diterima = ids.slice(0, 30);
  await db.poolMigrasi.query("UPDATE kelas_pelatihan SET status_kelas = 'BERJALAN' WHERE kelas_id = 1");
  const sesi = await db.poolMigrasi.query('SELECT sesi_id, nomor_sesi FROM sesi_pelatihan WHERE kelas_id = 1 ORDER BY nomor_sesi');
  const sesiId = (n) => sesi[n - 1].sesi_id;

  const item = (pid, status = 'HADIR', ubah = {}) => ({
    pendaftaran_id: pid, status_hadir: status, sync_key: `K1-S5-P${pid}-${Math.random().toString(16).slice(2, 8)}`,
    dicatat_pada: '2027-01-19T02:30:00.000Z', ...ubah,
  });

  await t.test('TC-003: 30 presensi offline terkirim ≤ 5 detik; dikirim ulang dan bersamaan tetap tanpa dobel', async () => {
    const paket = { kelas_id: 1, sesi_id: sesiId(5), presensi_items: diterima.map((pid, i) => item(pid, i % 10 === 0 ? 'IZIN' : 'HADIR')) };
    const t0 = Date.now();
    const r = await kirim(paket, instruktur);
    const lama = Date.now() - t0;
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.data, { total_diterima: 30, berhasil_disimpan: 30, koreksi: 0, duplikat_dilewati: 0, ditolak: [] });
    assert.ok(lama < 5000, `terkirim dalam ${lama} ms`);

    const ulang = await kirim(paket, instruktur);
    assert.equal(ulang.json.data.berhasil_disimpan, 0);
    assert.equal(ulang.json.data.duplikat_dilewati, 30);

    // Tombol Sinkronkan ditekan bersamaan dengan sinyal kembali: dua paket sama tiba bersamaan.
    const paket4 = { kelas_id: 1, sesi_id: sesiId(4), presensi_items: diterima.map((pid) => item(pid)) };
    const [a, b] = await Promise.all([kirim(paket4, instruktur), kirim(paket4, instruktur)]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(a.json.data.berhasil_disimpan + b.json.data.berhasil_disimpan, 30);
    assert.equal(a.json.data.duplikat_dilewati + b.json.data.duplikat_dilewati, 30);

    assert.equal(await hitung('SELECT COUNT(*) n FROM presensi WHERE sesi_id = ?', [sesiId(5)]), 30);
    assert.equal(await hitung('SELECT COUNT(*) n FROM presensi WHERE sesi_id = ?', [sesiId(4)]), 30);
    const r5 = await satu('SELECT dicatat_oleh, dicatat_pada FROM presensi WHERE sesi_id = ? LIMIT 1', [sesiId(5)]);
    assert.equal(r5.dicatat_oleh, db.staf.instruktur);
    assert.equal(String(r5.dicatat_pada).slice(0, 19), '2027-01-19 02:30:00', 'waktu dicatat di HP');
  });

  await t.test('REQ-F03 (1)(3): item bukan peserta DISETUJUI kelas ini atau status lain → masuk daftar ditolak', async () => {
    const paket = { kelas_id: 1, sesi_id: sesiId(3), presensi_items: [
      item(diterima[0]), item(ditolakId), item(diterima[1], 'TERLAMBAT'), item(999999), item(diterima[2], 'HADIR', { sync_key: 'x' }),
    ] };
    const r = await kirim(paket, instruktur);
    assert.equal(r.status, 200);
    assert.equal(r.json.data.berhasil_disimpan, 1);
    assert.deepEqual(r.json.data.ditolak.map((d) => d.kode), ['BUKAN_PESERTA_KELAS', 'STATUS_TIDAK_VALID', 'BUKAN_PESERTA_KELAS', 'ISIAN_TIDAK_VALID']);
    assert.equal(await hitung('SELECT COUNT(*) n FROM presensi WHERE sesi_id = ?', [sesiId(3)]), 1);
  });

  await t.test('REQ-F03 (2): koreksi setelah tersimpan wajib alasan dan tercatat di audit', async () => {
    const pid = diterima[5];
    const tanpa = await kirim({ kelas_id: 1, sesi_id: sesiId(5), presensi_items: [item(pid, 'ALFA')] }, instruktur);
    assert.equal(tanpa.json.data.ditolak[0].kode, 'ALASAN_KOREKSI_WAJIB');
    assert.equal((await satu('SELECT status_hadir s FROM presensi WHERE pendaftaran_id = ? AND sesi_id = ?', [pid, sesiId(5)])).s, 'HADIR');

    const sama = await kirim({ kelas_id: 1, sesi_id: sesiId(5), presensi_items: [item(pid, 'HADIR')] }, instruktur);
    assert.equal(sama.json.data.duplikat_dilewati, 1, 'status sama dengan kunci baru: tidak ada perubahan');

    const k = item(pid, 'ALFA', { alasan_koreksi: '  Salah pilih   saat mengisi ' });
    const r = await kirim({ kelas_id: 1, sesi_id: sesiId(5), presensi_items: [k] }, instruktur);
    assert.equal(r.json.data.berhasil_disimpan, 1);
    assert.equal(r.json.data.koreksi, 1);
    const row = await satu('SELECT presensi_id, status_hadir, sync_key FROM presensi WHERE pendaftaran_id = ? AND sesi_id = ?', [pid, sesiId(5)]);
    assert.equal(row.status_hadir, 'ALFA');
    assert.equal(row.sync_key, k.sync_key);
    assert.equal(await hitung('SELECT COUNT(*) n FROM presensi WHERE pendaftaran_id = ? AND sesi_id = ?', [pid, sesiId(5)]), 1, 'satu catatan per sesi');
    const audit = await satu("SELECT aktor, pengguna_id, nilai_sebelum, nilai_sesudah, alasan FROM audit_log WHERE entitas = 'PRESENSI' AND entitas_id = ? AND aksi = 'KOREKSI_PRESENSI'", [row.presensi_id]);
    assert.deepEqual({ ...audit }, { aktor: 'STAF', pengguna_id: db.staf.instruktur, nilai_sebelum: 'HADIR', nilai_sesudah: 'ALFA', alasan: 'Salah pilih saat mengisi' });
    // Paket koreksi terkirim ulang: dilewati, tidak diaudit dua kali.
    const ulang = await kirim({ kelas_id: 1, sesi_id: sesiId(5), presensi_items: [k] }, instruktur);
    assert.equal(ulang.json.data.duplikat_dilewati, 1);
    assert.equal(await hitung("SELECT COUNT(*) n FROM audit_log WHERE entitas = 'PRESENSI' AND entitas_id = ?", [row.presensi_id]), 1);
  });

  await t.test('hak akses: tanpa login 401, Selektor 403, Instruktur kelas lain 403 ERR_NOT_CLASS_INSTRUCTOR', async () => {
    const paket = { kelas_id: 1, sesi_id: sesiId(2), presensi_items: [item(diterima[0])] };
    assert.equal((await kirim(paket)).json.error.code, 'ERR_UNAUTHORIZED_SESSION');
    assert.equal((await kirim(paket, selektor)).json.error.code, 'ERR_FORBIDDEN_ROLE');
    const r = await kirim(paket, instruktur2);
    assert.equal(r.status, 403);
    assert.equal(r.json.error.code, 'ERR_NOT_CLASS_INSTRUCTOR');
    assert.equal(await hitung('SELECT COUNT(*) n FROM presensi WHERE sesi_id = ?', [sesiId(2)]), 0);
  });

  await t.test('paket salah → 400 ERR_INVALID_BATCH_PAYLOAD; sesi belum mulai / kelas belum berjalan → 409', async () => {
    for (const body of [{}, { kelas_id: 1, sesi_id: sesiId(2), presensi_items: [] }, { kelas_id: 1, sesi_id: sesiId(2), presensi_items: 'x' },
      { kelas_id: 1, sesi_id: 999999, presensi_items: [item(diterima[0])] }]) {
      const r = await kirim(body, instruktur);
      assert.equal(r.status, 400);
      assert.equal(r.json.error.code, 'ERR_INVALID_BATCH_PAYLOAD');
    }
    const besok = await kirim({ kelas_id: 1, sesi_id: sesiId(6), presensi_items: [item(diterima[0])] }, instruktur);
    assert.equal(besok.status, 409);
    assert.equal(besok.json.error.code, 'ERR_SESSION_NOT_STARTED');
    const [s2] = await db.poolMigrasi.query('SELECT sesi_id FROM sesi_pelatihan WHERE kelas_id = 2 AND nomor_sesi = 1');
    const dibuka = await kirim({ kelas_id: 2, sesi_id: s2.sesi_id, presensi_items: [item(diterima[0])] }, instruktur2);
    assert.equal(dibuka.status, 409);
    assert.equal(dibuka.json.error.code, 'ERR_CLASS_NOT_RUNNING');
  });

  await t.test('halaman presensi: hanya peserta DISETUJUI, status server terisi, tanpa NIK (REQ-N01)', async () => {
    const h = await api(srv.url, '/instruktur/presensi?kelas=1&sesi=5', { cookie: instruktur });
    assert.equal(h.status, 200);
    assert.match(h.teks, /Sesi 5 dari 10/);
    assert.match(h.teks, /30 peserta diterima/);
    assert.ok(!h.teks.includes('Peserta 31'), 'pendaftar yang ditolak tidak muncul');
    assert.ok(!/\d{16}/.test(h.teks), 'halaman di HP tanpa NIK utuh');
    assert.ok(!h.teks.includes('xxxxxxxx'), 'bahkan NIK samaran tidak dikirim ke HP');
    // Sesi yang belum dimulai tidak bisa dipilih: jatuh ke sesi terakhir yang sudah mulai.
    const masaDepan = await api(srv.url, '/instruktur/presensi?kelas=1&sesi=8', { cookie: instruktur });
    assert.match(masaDepan.teks, /Sesi 5 dari 10/);
    // Instruktur lain: kelas 2 belum berjalan → tidak ada kelas.
    const lain = await api(srv.url, '/instruktur/presensi?kelas=1', { cookie: instruktur2 });
    assert.match(lain.teks, /Belum ada kelas berjalan/);
    assert.ok(!lain.teks.includes('Peserta 01'));
  });

  await t.test('Service Worker dan idb dilayani dari situs sendiri', async () => {
    const sw = await fetch(srv.url + '/sw.js');
    assert.equal(sw.status, 200);
    assert.match(sw.headers.get('content-type'), /javascript/);
    const idb = await fetch(srv.url + '/vendor/idb.js');
    assert.equal(idb.status, 200);
    assert.match(await idb.text(), /export \{[^}]*openDB/);
  });
});
