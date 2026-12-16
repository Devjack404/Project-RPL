// Uji integrasi login staf (UC-01) dan seleksi (REQ-F02, REQ-D01, REQ-D05, REQ-N01) dengan MariaDB sungguhan.
// Termasuk TC-001 (peserta ke-30 menutup kuota, persetujuan bersamaan) dan TC-005 (NIK tersamar; Instruktur tanpa NIK utuh).
const test = require('node:test');
const assert = require('node:assert/strict');
const { adaDb, cfgUji, siapkanDb, jalankan, api, isian, SANDI_UJI } = require('./bantu');

const NIK_UTUH = /\d{16}/;

test('seleksi dan login staf (integrasi MariaDB)', { skip: !adaDb && 'DB_PASSWORD/DB_MIGRASI_PASSWORD belum diisi di .env' }, async (t) => {
  const db = await siapkanDb();
  const cfg = cfgUji();
  // Jam server maju 1 detik tiap dibaca, agar urutan created_at antrean jelas.
  let detik = 0;
  const jam = () => new Date(Date.UTC(2026, 9, 28, 5, 0, 0) + 1000 * detik++);
  const srv = await jalankan(db.poolApp, cfg, jam);
  t.after(async () => { await srv.tutup(); await db.tutup(); });

  const masuk = async (username) => {
    const r = await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username, sandi: SANDI_UJI } });
    assert.equal(r.status, 200, `login ${username}`);
    return r.cookie;
  };
  const daftar = async (ubah = {}) => {
    const body = isian(ubah);
    const r = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    return { id: r.json.data.pendaftaran_id, nik: body.nik };
  };
  const putuskan = (id, body, cookie) => api(srv.url, `/api/v1/seleksi/${id}`, { method: 'PATCH', body, cookie });
  const satu = async (sql, p = []) => (await db.poolMigrasi.query(sql, p))[0];
  const hitung = async (sql, p = []) => Number((await satu(sql, p)).n);

  const selektor = await masuk('selektor');
  const selektor2 = await masuk('selektor2');
  const instruktur = await masuk('instruktur');
  const pengurus = await masuk('pengurus');

  // ---------------- Login, logout, penjaga halaman ----------------

  await t.test('halaman staf tanpa login → dialihkan ke /staf/masuk dengan alamat kembali', async () => {
    const r = await api(srv.url, '/selektor/antrean?kelas=2');
    assert.equal(r.status, 302);
    const res = await fetch(srv.url + '/selektor/antrean?kelas=2', { redirect: 'manual' });
    assert.equal(res.headers.get('location'), '/staf/masuk?ke=%2Fselektor%2Fantrean%3Fkelas%3D2');
    const m = await api(srv.url, '/staf/masuk');
    assert.equal(m.status, 200);
    assert.match(m.teks, /Masuk staf/);
    // Halaman lama /masuk dihapus tanpa alias: setara dengan /pemuda/masuk, staf masuk di /staf/masuk.
    assert.equal((await api(srv.url, '/masuk')).status, 404);
  });

  await t.test('sudah login: /staf/masuk langsung ke halaman peran; ?ke= hanya jalur di situs ini', async () => {
    const lokasi = async (jalur, cookie) => (await fetch(srv.url + jalur, { headers: { Cookie: cookie }, redirect: 'manual' })).headers.get('location');
    assert.equal(await lokasi('/staf/masuk', selektor), '/selektor/antrean');
    assert.equal(await lokasi('/staf/masuk', instruktur), '/instruktur/presensi');
    assert.equal(await lokasi('/staf/masuk?ke=%2F%2Fjahat.example', selektor), '/selektor/antrean');
    assert.equal(await lokasi('/staf/masuk?ke=https%3A%2F%2Fjahat.example', selektor), '/selektor/antrean');
    assert.equal(await lokasi('/staf/masuk?ke=%2Fselektor%2Fantrean%3Fkelas%3D2', selektor), '/selektor/antrean?kelas=2');
  });

  await t.test('peran salah: Instruktur ke antrean → 403; Selektor ke presensi → 403', async () => {
    assert.equal((await api(srv.url, '/selektor/antrean', { cookie: instruktur })).status, 403);
    assert.equal((await api(srv.url, '/instruktur/presensi', { cookie: selektor })).status, 403);
    assert.equal((await api(srv.url, '/instruktur/presensi', { cookie: instruktur })).status, 200);
  });

  await t.test('keluar: sesi dihapus, cookie lama tidak berlaku lagi', async () => {
    const c = await masuk('selektor');
    assert.equal((await api(srv.url, '/api/v1/auth/saya', { cookie: c })).status, 200);
    const r = await api(srv.url, '/keluar', { method: 'POST', cookie: c });
    assert.equal(r.status, 303);
    const saya = await api(srv.url, '/api/v1/auth/saya', { cookie: c });
    assert.equal(saya.status, 401);
    assert.equal(saya.json.error.code, 'ERR_UNAUTHORIZED_SESSION');
  });

  // ---------------- Antrean dan TC-005 ----------------

  const a = await daftar({ kelas_id: 2, nama: 'Pertama Daftar' });
  const b = await daftar({ kelas_id: 2, nama: 'Kedua Daftar' });
  const c = await daftar({ kelas_id: 2, nama: 'Ketiga Daftar' });

  await t.test('REQ-F02 (1): antrean urut created_at naik, hanya DIAJUKAN', async () => {
    const r = await api(srv.url, '/api/v1/seleksi?kelas_id=2', { cookie: selektor });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.data.antrean.map((x) => x.pendaftaran_id), [a.id, b.id, c.id]);
    assert.equal(r.json.data.kelas.kuota, 20);
    assert.equal(r.json.data.kelas.disetujui, 0);
  });

  await t.test('TC-005: antrean (API dan halaman) hanya memuat NIK tersamar', async () => {
    for (const cookie of [selektor, pengurus]) {
      const r = await api(srv.url, '/api/v1/seleksi?kelas_id=2', { cookie });
      assert.equal(r.status, 200);
      for (const x of r.json.data.antrean) assert.match(x.nik_samaran, /^\d{4}x{8}\d{4}$/);
      assert.ok(!NIK_UTUH.test(r.teks), 'jawaban API tidak boleh memuat 16 angka berurutan');
      const h = await api(srv.url, '/selektor/antrean?kelas=2', { cookie });
      assert.equal(h.status, 200);
      for (const p of [a, b, c]) assert.ok(!h.teks.includes(p.nik), 'halaman antrean tanpa NIK utuh');
      assert.match(h.teks, /3302xxxxxxxx\d{4}/);
    }
  });

  await t.test('TC-005: Instruktur tidak mendapat NIK utuh (antrean dan detail ditolak 403)', async () => {
    const api403 = await api(srv.url, '/api/v1/seleksi?kelas_id=2', { cookie: instruktur });
    assert.equal(api403.status, 403);
    assert.equal(api403.json.error.code, 'ERR_FORBIDDEN_ROLE');
    const detail = await api(srv.url, `/selektor/antrean/${a.id}`, { cookie: instruktur });
    assert.equal(detail.status, 403);
    assert.ok(!detail.teks.includes(a.nik));
    assert.equal((await api(srv.url, '/api/v1/seleksi?kelas_id=2')).status, 401);
  });

  await t.test('REQ-N01: NIK utuh hanya di halaman detail Selektor; pembukaannya dicatat di audit', async () => {
    const sebelum = await hitung("SELECT COUNT(*) n FROM audit_log WHERE aksi = 'LIHAT_NIK' AND entitas_id = ?", [a.id]);
    const s = await api(srv.url, `/selektor/antrean/${a.id}`, { cookie: selektor });
    assert.equal(s.status, 200);
    assert.ok(s.teks.includes(a.nik), 'Selektor melihat NIK utuh');
    const audit = await satu("SELECT aktor, pengguna_id FROM audit_log WHERE aksi = 'LIHAT_NIK' AND entitas_id = ? ORDER BY audit_id DESC LIMIT 1", [a.id]);
    assert.equal(audit.aktor, 'STAF');
    assert.equal(audit.pengguna_id, db.staf.selektor);
    assert.equal(await hitung("SELECT COUNT(*) n FROM audit_log WHERE aksi = 'LIHAT_NIK' AND entitas_id = ?", [a.id]), sebelum + 1);
    const res = await fetch(`${srv.url}/selektor/antrean/${a.id}`, { headers: { Cookie: selektor } });
    assert.equal(res.headers.get('cache-control'), 'no-store', 'halaman ber-NIK tidak disimpan cache');
    const sesudah = sebelum + 2;

    const p = await api(srv.url, `/selektor/antrean/${a.id}`, { cookie: pengurus });
    assert.equal(p.status, 200);
    assert.ok(!p.teks.includes(a.nik), 'Pengurus inti tidak melihat NIK utuh');
    assert.match(p.teks, /3302xxxxxxxx\d{4}/);
    assert.equal(await hitung("SELECT COUNT(*) n FROM audit_log WHERE aksi = 'LIHAT_NIK' AND entitas_id = ?", [a.id]), sesudah, 'Pengurus tidak membuka NIK');
  });

  // ---------------- Keputusan ----------------

  await t.test('PATCH seleksi: hanya Selektor (Pengurus/Instruktur 403, tanpa login 401)', async () => {
    for (const cookie of [pengurus, instruktur]) {
      const r = await putuskan(a.id, { keputusan: 'SETUJUI' }, cookie);
      assert.equal(r.status, 403);
      assert.equal(r.json.error.code, 'ERR_FORBIDDEN_ROLE');
    }
    assert.equal((await putuskan(a.id, { keputusan: 'SETUJUI' })).status, 401);
    assert.equal((await satu('SELECT status_pendaftaran s FROM pendaftaran WHERE pendaftaran_id = ?', [a.id])).s, 'DIAJUKAN');
  });

  await t.test('REQ-F02 (2): Tolak tanpa alasan → 422 ERR_REASON_MANDATORY; isian salah → 400/404', async () => {
    for (const alasan of [undefined, '', '   ']) {
      const r = await putuskan(b.id, { keputusan: 'TOLAK', alasan_penolakan: alasan }, selektor);
      assert.equal(r.status, 422);
      assert.equal(r.json.error.code, 'ERR_REASON_MANDATORY');
      assert.equal(r.json.error.message, 'Alasan penolakan wajib diisi.');
    }
    assert.equal((await putuskan(b.id, { keputusan: 'TERIMA' }, selektor)).status, 400);
    const nik = await putuskan(b.id, { keputusan: 'TOLAK', alasan_penolakan: `NIK ${b.nik} salah` }, selektor);
    assert.equal(nik.status, 400, 'alasan tidak boleh memuat NIK');
    assert.ok(!nik.teks.includes(b.nik));
    assert.equal((await putuskan(999999, { keputusan: 'SETUJUI' }, selektor)).status, 404);
    assert.equal((await satu('SELECT status_pendaftaran s FROM pendaftaran WHERE pendaftaran_id = ?', [b.id])).s, 'DIAJUKAN');
  });

  await t.test('Tolak dengan alasan → DITOLAK, pelaku + waktu + audit TOLAK', async () => {
    const r = await putuskan(b.id, { keputusan: 'TOLAK', alasan_penolakan: '  Domisili di luar   wilayah desa yang dilayani ' }, selektor);
    assert.equal(r.status, 200);
    assert.equal(r.json.data.status_pendaftaran, 'DITOLAK');
    assert.equal(r.json.data.pendaftaran_id, b.id);
    assert.match(r.json.data.diputuskan_pada, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/);
    const row = await satu('SELECT status_pendaftaran, alasan_penolakan, diputuskan_oleh, diputuskan_pada FROM pendaftaran WHERE pendaftaran_id = ?', [b.id]);
    assert.equal(row.alasan_penolakan, 'Domisili di luar wilayah desa yang dilayani');
    assert.equal(row.diputuskan_oleh, db.staf.selektor);
    assert.ok(row.diputuskan_pada);
    const audit = await satu("SELECT aktor, pengguna_id, nilai_sebelum, nilai_sesudah, alasan FROM audit_log WHERE entitas = 'PENDAFTARAN' AND entitas_id = ? AND aksi = 'TOLAK'", [b.id]);
    assert.deepEqual({ ...audit }, { aktor: 'STAF', pengguna_id: db.staf.selektor, nilai_sebelum: 'DIAJUKAN', nilai_sesudah: 'DITOLAK', alasan: 'Domisili di luar wilayah desa yang dilayani' });
  });

  await t.test('REQ-F02 (3): keputusan tidak bisa diulang atau diubah → 409 ERR_ALREADY_DECIDED', async () => {
    assert.equal((await putuskan(a.id, { keputusan: 'SETUJUI' }, selektor)).status, 200);
    for (const [id, body] of [[a.id, { keputusan: 'SETUJUI' }], [a.id, { keputusan: 'TOLAK', alasan_penolakan: 'ubah' }],
      [b.id, { keputusan: 'SETUJUI' }], [b.id, { keputusan: 'TOLAK', alasan_penolakan: 'lagi' }]]) {
      const r = await putuskan(id, body, selektor2);
      assert.equal(r.status, 409);
      assert.equal(r.json.error.code, 'ERR_ALREADY_DECIDED');
    }
    assert.equal((await satu('SELECT status_pendaftaran s FROM pendaftaran WHERE pendaftaran_id = ?', [a.id])).s, 'DISETUJUI');
    assert.equal(await hitung("SELECT COUNT(*) n FROM audit_log WHERE entitas_id = ? AND aksi IN ('SETUJUI','TOLAK')", [a.id]), 1);
    const q = await api(srv.url, '/api/v1/seleksi?kelas_id=2', { cookie: selektor });
    assert.deepEqual(q.json.data.antrean.map((x) => x.pendaftaran_id), [c.id]);
    assert.equal(q.json.data.kelas.disetujui, 1);
  });

  // ---------------- REQ-D01 kuota, TC-001 ----------------

  await t.test('TC-001: peserta ke-30 menutup kuota; 4 persetujuan bersamaan di posisi 29 → hanya 1 berhasil', async () => {
    const semua = [];
    for (let i = 0; i < 33; i += 1) semua.push(await daftar({ kelas_id: 1, nama: `Peserta ${i + 1}` }));
    for (const p of semua.slice(0, 29)) {
      const r = await putuskan(p.id, { keputusan: 'SETUJUI' }, selektor);
      assert.equal(r.status, 200);
    }
    assert.equal(await hitung("SELECT COUNT(*) n FROM pendaftaran WHERE kelas_id = 1 AND status_pendaftaran = 'DISETUJUI'"), 29);

    // Dua Selektor menekan Setujui bersamaan untuk empat pendaftar tersisa.
    const sisa = semua.slice(29);
    const hasil = await Promise.all(sisa.map((p, i) => putuskan(p.id, { keputusan: 'SETUJUI' }, i % 2 ? selektor2 : selektor)));
    const ok = hasil.filter((r) => r.status === 200);
    const gagal = hasil.filter((r) => r.status !== 200);
    assert.equal(ok.length, 1, 'tepat satu persetujuan berhasil');
    assert.equal(gagal.length, 3);
    for (const r of gagal) {
      assert.equal(r.status, 409);
      assert.equal(r.json.error.code, 'ERR_QUOTA_FULL');
    }
    assert.equal(ok[0].json.data.kuota_disetujui, 30);
    assert.equal(ok[0].json.data.kuota_penuh, true);
    assert.equal(ok[0].json.data.ditolak_otomatis, 3);

    assert.equal(await hitung("SELECT COUNT(*) n FROM pendaftaran WHERE kelas_id = 1 AND status_pendaftaran = 'DISETUJUI'"), 30);
    assert.equal(await hitung("SELECT COUNT(*) n FROM pendaftaran WHERE kelas_id = 1 AND status_pendaftaran = 'DIAJUKAN'"), 0);
    assert.equal((await satu('SELECT status_kelas s FROM kelas_pelatihan WHERE kelas_id = 1')).s, 'KUOTA_PENUH');

    const ditolak = await db.poolMigrasi.query(
      "SELECT pendaftaran_id, alasan_penolakan, diputuskan_oleh, diputuskan_pada FROM pendaftaran WHERE kelas_id = 1 AND status_pendaftaran = 'DITOLAK'");
    assert.equal(ditolak.length, 3);
    for (const d of ditolak) {
      assert.equal(d.alasan_penolakan, 'Kuota kelas telah terpenuhi (30 peserta)');
      assert.equal(d.diputuskan_oleh, null, 'ditolak oleh sistem');
      assert.ok(d.diputuskan_pada);
    }
    const ids = ditolak.map((d) => d.pendaftaran_id);
    assert.equal(await hitung(
      `SELECT COUNT(*) n FROM audit_log WHERE aksi = 'TOLAK_OTOMATIS' AND aktor = 'SISTEM' AND pengguna_id IS NULL
         AND alasan = 'Kuota kelas telah terpenuhi (30 peserta)' AND entitas_id IN (${ids.map(() => '?').join(',')})`, ids), 3);
    assert.equal(await hitung("SELECT COUNT(*) n FROM audit_log WHERE entitas = 'KELAS' AND entitas_id = 1 AND aksi = 'KUOTA_PENUH' AND aktor = 'SISTEM'"), 1);

    // Setelah penuh: pendaftaran baru ke kelas itu ditolak; menyetujui yang ditolak otomatis → 409 ERR_QUOTA_FULL.
    const baru = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: isian({ kelas_id: 1 }) });
    assert.equal(baru.status, 409);
    assert.equal(baru.json.error.code, 'ERR_CLASS_NOT_OPEN');
    const lagi = await putuskan(ids[0], { keputusan: 'SETUJUI' }, selektor);
    assert.equal(lagi.status, 409);
    assert.equal(lagi.json.error.code, 'ERR_QUOTA_FULL');
    const q = await api(srv.url, '/api/v1/seleksi?kelas_id=1', { cookie: selektor });
    assert.equal(q.json.data.antrean.length, 0);
    assert.equal(q.json.data.kelas.status, 'KUOTA_PENUH');
  });

  await t.test('REQ-D01: kuota kelas di bawah 30 (kuota 2), 5 persetujuan bersamaan → total tetap 2', async () => {
    const r = await db.poolMigrasi.query(
      `INSERT INTO kelas_pelatihan (nama_kelas, jenis_keterampilan, tanggal_mulai, tanggal_selesai, kuota_maks, instruktur_id, status_kelas)
       VALUES ('Kelas Kecil', 'Uji', '2027-03-01', '2027-04-01', 2, ?, 'DIBUKA')`, [db.staf.instruktur]);
    const kelasId = r.insertId;
    const ps = [];
    for (let i = 0; i < 6; i += 1) ps.push(await daftar({ kelas_id: kelasId }));
    assert.equal((await putuskan(ps[0].id, { keputusan: 'SETUJUI' }, selektor)).status, 200);
    const hasil = await Promise.all(ps.slice(1).map((p, i) => putuskan(p.id, { keputusan: 'SETUJUI' }, i % 2 ? selektor2 : selektor)));
    assert.deepEqual(hasil.map((h) => h.status).sort(), [200, 409, 409, 409, 409]);
    assert.equal(await hitung("SELECT COUNT(*) n FROM pendaftaran WHERE kelas_id = ? AND status_pendaftaran = 'DISETUJUI'", [kelasId]), 2);
    // Keputusan sementara (Fitur_MVP 7): angka di alasan mengikuti kuota kelas.
    assert.equal(await hitung("SELECT COUNT(*) n FROM pendaftaran WHERE kelas_id = ? AND alasan_penolakan = 'Kuota kelas telah terpenuhi (2 peserta)'", [kelasId]), 4);
  });

  await t.test('REQ-D05: semua keputusan seleksi diaudit; audit tanpa NIK utuh', async () => {
    const keputusan = await hitung("SELECT COUNT(*) n FROM pendaftaran WHERE status_pendaftaran IN ('DISETUJUI','DITOLAK')");
    const audit = await hitung("SELECT COUNT(*) n FROM audit_log WHERE entitas = 'PENDAFTARAN' AND aksi IN ('SETUJUI','TOLAK','TOLAK_OTOMATIS')");
    assert.equal(audit, keputusan);
    assert.equal(await hitung(
      "SELECT COUNT(*) n FROM audit_log WHERE CONCAT_WS(' ', nilai_sebelum, nilai_sesudah, alasan) REGEXP '[0-9]{16}'"), 0);
  });
});
