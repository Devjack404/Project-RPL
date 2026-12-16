// Uji integrasi POST /api/v1/pendaftaran (REQ-F01, REQ-F05, REQ-D03, REQ-D04, REQ-D05) dengan MariaDB sungguhan.
const test = require('node:test');
const assert = require('node:assert/strict');
const { adaDb, cfgUji, siapkanDb, jalankan, api, buatNik, isian, SANDI_UJI } = require('./bantu');
const { dekripsiNik } = require('../lib/keamanan');

// Jam server tetap: 28 Okt 2026 12.00 WIB (tanggal pendaftaran TC-004).
const JAM = new Date('2026-10-28T05:00:00.000Z');

test('pendaftaran (integrasi MariaDB)', { skip: !adaDb && 'DB_PASSWORD/DB_MIGRASI_PASSWORD belum diisi di .env' }, async (t) => {
  const db = await siapkanDb();
  const cfg = cfgUji();
  const srv = await jalankan(db.poolApp, cfg, () => JAM);
  t.after(async () => { await srv.tutup(); await db.tutup(); });
  const daftar = (body, cookie) => api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body, cookie });
  const hitung = async (sql, p = []) => Number((await db.poolMigrasi.query(sql, p))[0].n);

  await t.test('kesehatan: server dan basis data ok', async () => {
    const r = await api(srv.url, '/api/v1/kesehatan');
    assert.equal(r.status, 200);
    assert.equal(r.json.data.basis_data, 'ok');
  });

  await t.test('TC-004: lahir 29 Okt 2008, daftar 28 Okt 2026 → 400 ERR_AGE_OUT_OF_RANGE', async () => {
    const sebelum = await hitung('SELECT COUNT(*) n FROM pendaftaran');
    const r = await daftar(isian({ tanggal_lahir: '2008-10-29' }));
    assert.equal(r.status, 400);
    assert.equal(r.json.error.code, 'ERR_AGE_OUT_OF_RANGE');
    assert.equal(r.json.error.message, 'Pendaftar wajib berusia 18 hingga 29 tahun.');
    assert.equal(r.json.error.field, 'tanggal_lahir');
    assert.equal(await hitung('SELECT COUNT(*) n FROM pendaftaran'), sebelum, 'tidak ada yang tersimpan');
  });

  await t.test('REQ-D03 batas: tepat 18 dan 29 th 364 hr diterima; tepat 30 ditolak', async () => {
    assert.equal((await daftar(isian({ tanggal_lahir: '2008-10-28' }))).status, 201);
    assert.equal((await daftar(isian({ tanggal_lahir: '1996-10-29' }))).status, 201);
    const r = await daftar(isian({ tanggal_lahir: '1996-10-28' }));
    assert.equal(r.status, 400);
    assert.equal(r.json.error.code, 'ERR_AGE_OUT_OF_RANGE');
  });

  await t.test('REQ-D03: tanggal hari ini dari jam server di WIB, bukan dari HP', async () => {
    // 28 Okt 18.00 UTC = 29 Okt 01.00 WIB → lahir 29 Okt 2008 sudah 18 tahun.
    const malam = await jalankan(db.poolApp, cfg, () => new Date('2026-10-28T18:00:00.000Z'));
    try {
      const r = await api(malam.url, '/api/v1/pendaftaran', { method: 'POST', body: isian({ tanggal_lahir: '2008-10-29' }) });
      assert.equal(r.status, 201);
    } finally { await malam.tutup(); }
  });

  await t.test('REQ-D04: NIK salah → 400 ERR_INVALID_NIK, tanpa NIK di jawaban', async () => {
    const kasus = [
      '330212281005001', // 15 angka
      '3302122810050O12', // huruf O
      '3302122810060012', // digit 7–12 tidak cocok (tahun)
      '3302126810050012', // pola perempuan untuk pendaftar L
      '3302122810050000', // 4 digit terakhir 0000
      '3302123210050012', // tanggal 32
      '3302122813050012', // bulan 13
    ];
    for (const nik of kasus) {
      const r = await daftar(isian({ nik }));
      assert.equal(r.status, 400, nik);
      assert.equal(r.json.error.code, 'ERR_INVALID_NIK', nik);
      assert.equal(r.json.error.field, 'nik');
      assert.ok(!r.teks.includes(nik), 'jawaban tidak boleh memuat NIK');
    }
    const semuaSama = await daftar(isian({ nik: '1111111111111111', tanggal_lahir: '2011-11-11' }));
    assert.equal(semuaSama.status, 400);
  });

  await t.test('REQ-D04: perempuan memakai tanggal +40', async () => {
    const r = await daftar(isian({ jenis_kelamin: 'P', tanggal_lahir: '2003-05-12', nik: buatNik('2003-05-12', 'P', { urut: '0777' }) }));
    assert.equal(r.status, 201);
  });

  await t.test('REQ-D04 (f): kode kecamatan lain → tetap 201 dengan peringatan', async () => {
    const r = await daftar(isian({ nik: buatNik('2005-10-28', 'L', { kecamatan: '337412', urut: '0003' }) }));
    assert.equal(r.status, 201);
    assert.deepEqual(r.json.data.peringatan, ['WILAYAH_BERBEDA']);
  });

  await t.test('REQ-F01 (3): tanpa persetujuan data → 422 ERR_DATA_CONSENT_REQUIRED', async () => {
    for (const v of [false, 'true', undefined]) {
      const r = await daftar(isian({ persetujuan_data: v }));
      assert.equal(r.status, 422);
      assert.equal(r.json.error.code, 'ERR_DATA_CONSENT_REQUIRED');
    }
  });

  await t.test('REQ-F01 (1): sukses → DIAJUKAN, kode peserta, created_at dari server', async () => {
    const r = await daftar(isian({ created_at: '2020-01-01T00:00:00.000Z', status_pendaftaran: 'DISETUJUI' }));
    assert.equal(r.status, 201);
    const d = r.json.data;
    assert.equal(d.status_pendaftaran, 'DIAJUKAN');
    assert.match(d.kode_peserta, /^DM-[2-9A-HJKMNP-Z]{6}$/);
    assert.equal(d.created_at, JAM.toISOString(), 'waktu dari jam server, bukan dari isian');
    const row = (await db.poolMigrasi.query('SELECT status_pendaftaran, created_at FROM pendaftaran WHERE pendaftaran_id = ?', [d.pendaftaran_id]))[0];
    assert.equal(row.status_pendaftaran, 'DIAJUKAN');
    assert.equal(row.created_at, '2026-10-28 05:00:00.000');
  });

  await t.test('NIK tersimpan terenkripsi + HMAC + samaran; audit tanpa NIK', async () => {
    const body = isian();
    const r = await daftar(body);
    assert.equal(r.status, 201);
    assert.ok(!r.teks.includes(body.nik));
    const p = (await db.poolMigrasi.query(
      `SELECT ps.* FROM peserta ps JOIN pendaftaran pd ON pd.peserta_id = ps.peserta_id WHERE pd.pendaftaran_id = ?`,
      [r.json.data.pendaftaran_id],
    ))[0];
    assert.equal(p.nik_samaran, body.nik.slice(0, 4) + 'xxxxxxxx' + body.nik.slice(12));
    assert.match(p.nik_hash, /^[0-9a-f]{64}$/);
    assert.equal(dekripsiNik(p.nik_enkripsi, cfg.kunci.nikEnkripsi), body.nik);
    assert.ok(!Buffer.from(p.nik_enkripsi).toString('latin1').includes(body.nik));
    assert.match(p.pin_hash, /^\$argon2id\$/);
    const audit = await db.poolMigrasi.query("SELECT * FROM audit_log WHERE entitas = 'PENDAFTARAN' AND entitas_id = ?", [r.json.data.pendaftaran_id]);
    assert.equal(audit.length, 1);
    assert.equal(audit[0].aksi, 'DAFTAR');
    assert.equal(audit[0].aktor, 'PESERTA');
    assert.ok(!JSON.stringify(audit[0]).includes(body.nik));
  });

  await t.test('REQ-F01 (2): NIK sama di kelas sama → 409 ERR_DUPLICATE_REGISTRATION', async () => {
    const body = isian();
    assert.equal((await daftar(body)).status, 201);
    const r = await daftar({ ...body, nama: 'Orang Lain' });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'ERR_DUPLICATE_REGISTRATION');
    assert.ok(!r.teks.includes(body.nik));
  });

  await t.test('NIK sama, dua pengajuan bersamaan di kelas sama → satu 201, satu 409', async () => {
    const body = isian();
    const hasil = await Promise.all([daftar(body), daftar(body)]);
    assert.deepEqual(hasil.map((h) => h.status).sort(), [201, 409]);
  });

  await t.test('NIK sama, 3 pengajuan bersamaan, 15 putaran (deadlock MariaDB 1213 tidak boleh jadi 500)', async () => {
    for (let i = 0; i < 15; i += 1) {
      const body = isian();
      const hasil = await Promise.all([daftar(body), daftar(body), daftar(body)]);
      assert.deepEqual(hasil.map((h) => h.status).sort(), [201, 409, 409], `putaran ${i}`);
      assert.ok(hasil.filter((h) => h.status === 409).every((h) => h.json.error.code === 'ERR_DUPLICATE_REGISTRATION'));
    }
  });

  await t.test('NIK sama di kelas lain: PIN lama → 201 kode sama; PIN beda → 409 ERR_PIN_MISMATCH', async () => {
    const body = isian();
    const pertama = await daftar(body);
    const salahPin = await daftar({ ...body, kelas_id: 2, pin: '583914' });
    assert.equal(salahPin.status, 409);
    assert.equal(salahPin.json.error.code, 'ERR_PIN_MISMATCH');
    const kedua = await daftar({ ...body, kelas_id: 2 });
    assert.equal(kedua.status, 201);
    assert.equal(kedua.json.data.kode_peserta, pertama.json.data.kode_peserta);
  });

  await t.test('kelas tidak DIBUKA / tidak ada → 409 ERR_CLASS_NOT_OPEN', async () => {
    const r1 = await db.poolMigrasi.query(
      `INSERT INTO kelas_pelatihan (nama_kelas, jenis_keterampilan, tanggal_mulai, tanggal_selesai, kuota_maks, instruktur_id, status_kelas)
       VALUES ('Kelas Draf', 'Uji', '2027-03-01', '2027-04-01', 30, ?, 'DRAF')`, [db.staf.instruktur],
    );
    for (const kelasId of [r1.insertId, 9999]) {
      const r = await daftar(isian({ kelas_id: kelasId }));
      assert.equal(r.status, 409);
      assert.equal(r.json.error.code, 'ERR_CLASS_NOT_OPEN');
    }
  });

  await t.test('isian tidak lengkap → 400 ERR_VALIDATION dengan field', async () => {
    const cek = async (ubah, field) => {
      const r = await daftar(isian(ubah));
      assert.equal(r.status, 400);
      assert.equal(r.json.error.code, 'ERR_VALIDATION');
      assert.equal(r.json.error.field, field);
    };
    await cek({ nama: ' ' }, 'nama');
    await cek({ dusun_rw: 'Dusun Lain' }, 'dusun_rw');
    await cek({ no_wa: '12345' }, 'no_wa');
    await cek({ pin: '12345' }, 'pin');
    await cek({ pin: '123456' }, 'pin');
    await cek({ tanggal_lahir: '2005-02-30' }, 'tanggal_lahir');
    await cek({ jenis_kelamin: 'X' }, 'jenis_kelamin');
  });

  await t.test('bukan JSON → 415; JSON rusak → 400', async () => {
    const r = await fetch(srv.url + '/api/v1/pendaftaran', { method: 'POST', body: 'a=b', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.equal(r.status, 415);
    const r2 = await fetch(srv.url + '/api/v1/pendaftaran', { method: 'POST', body: '{rusak', headers: { 'Content-Type': 'application/json' } });
    assert.equal(r2.status, 400);
    assert.equal((await r2.json()).error.code, 'ERR_INVALID_JSON');
  });

  await t.test('REQ-D05: audit_log hanya bisa ditambah', async () => {
    // Akun aplikasi: tidak punya hak UPDATE/DELETE.
    await assert.rejects(db.poolApp.query("UPDATE audit_log SET aksi = 'X'"), /command denied/i);
    await assert.rejects(db.poolApp.query('DELETE FROM audit_log'), /command denied/i);
    await assert.rejects(db.poolApp.query('TRUNCATE TABLE audit_log'), /command denied/i);
    // Akun migrasi (hak penuh): tetap ditolak trigger.
    await assert.rejects(db.poolMigrasi.query("UPDATE audit_log SET aksi = 'X'"), /hanya boleh ditambah/);
    await assert.rejects(db.poolMigrasi.query('DELETE FROM audit_log'), /hanya boleh ditambah/);
    // 16 angka berurutan (bentuk NIK) ditolak CHECK.
    await assert.rejects(db.poolApp.query(
      "INSERT INTO audit_log (aktor, entitas, entitas_id, aksi, nilai_sesudah, waktu_aksi) VALUES ('SISTEM', 'PESERTA', 1, 'UJI', '3302122810050012', UTC_TIMESTAMP())",
    ), /CONSTRAINT|check/i);
  });

  await t.test('login staf, peran, dan Selektor membantu pendaftaran (REQ-F05)', async () => {
    assert.equal((await api(srv.url, '/api/v1/auth/saya')).status, 401);
    const salah = await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username: 'selektor', sandi: 'salah' } });
    assert.equal(salah.status, 401);
    const masuk = await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username: 'selektor', sandi: SANDI_UJI } });
    assert.equal(masuk.status, 200);
    assert.ok(masuk.cookie, 'cookie sesi diberikan');
    const saya = await api(srv.url, '/api/v1/auth/saya', { cookie: masuk.cookie });
    assert.equal(saya.json.data.peran, 'SELEKTOR');

    const r = await daftar(isian(), masuk.cookie);
    assert.equal(r.status, 201);
    const row = (await db.poolMigrasi.query('SELECT didaftarkan_oleh FROM pendaftaran WHERE pendaftaran_id = ?', [r.json.data.pendaftaran_id]))[0];
    assert.equal(row.didaftarkan_oleh, db.staf.selektor);
    const audit = (await db.poolMigrasi.query("SELECT aktor, aksi, pengguna_id FROM audit_log WHERE entitas = 'PENDAFTARAN' AND entitas_id = ?", [r.json.data.pendaftaran_id]))[0];
    assert.deepEqual({ ...audit }, { aktor: 'STAF', aksi: 'DAFTAR_DIBANTU', pengguna_id: db.staf.selektor });

    const keluar = await api(srv.url, '/api/v1/auth/keluar', { method: 'POST', body: {}, cookie: masuk.cookie });
    assert.equal(keluar.status, 200);
    assert.equal((await api(srv.url, '/api/v1/auth/saya', { cookie: masuk.cookie })).status, 401);
  });

  await t.test('login dikunci setelah 5 kali gagal dalam 15 menit', async () => {
    for (let i = 0; i < 5; i += 1) {
      assert.equal((await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username: 'pengurus', sandi: 'salah' } })).status, 401);
    }
    const r = await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username: 'pengurus', sandi: SANDI_UJI } });
    assert.equal(r.status, 429);
    assert.equal(r.json.error.code, 'ERR_LOGIN_LOCKED');
  });

  await t.test('batas 3 pengajuan berhasil / jendela / IP; gagal tidak dihitung; Selektor bebas', async () => {
    const ketat = await jalankan(db.poolApp, cfgUji({ kunci: cfg.kunci, batasDaftar: { maks: 3, menit: 1, jendelaMs: 60000 } }), () => JAM);
    try {
      const kirim = (body, cookie) => api(ketat.url, '/api/v1/pendaftaran', { method: 'POST', body, cookie });
      assert.equal((await kirim(isian({ persetujuan_data: false }))).status, 422);
      for (let i = 0; i < 3; i += 1) assert.equal((await kirim(isian())).status, 201);
      const r = await kirim(isian());
      assert.equal(r.status, 429);
      assert.equal(r.json.error.code, 'ERR_TOO_MANY_REQUESTS');
      assert.match(r.json.error.message, /dalam 1 menit terakhir/);
      const masuk = await api(ketat.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username: 'selektor2', sandi: SANDI_UJI } });
      assert.equal((await kirim(isian(), masuk.cookie)).status, 201);
    } finally { await ketat.tutup(); }
  });

  await t.test('beranda "/": tamu melihat halaman perkenalan, staf ke halaman perannya; halaman peta dan /komponen sudah tidak ada', async () => {
    const tamu = await api(srv.url, '/');
    assert.equal(tamu.status, 200);
    assert.match(tamu.teks, /Kelas yang sedang dibuka/);
    const hal = await api(srv.url, '/pendaftaran');
    assert.match(hal.teks, /href="\/staf\/masuk"/);
    assert.match(hal.teks, /href="\/pemuda\/masuk"/);
    assert.doesNotMatch(hal.teks, /Prototipe DayaMuda|href="\/komponen"/);
    assert.equal((await api(srv.url, '/komponen')).status, 404);
    const instruktur = await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username: 'instruktur', sandi: SANDI_UJI } });
    const r = await api(srv.url, '/', { cookie: instruktur.cookie });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), '/instruktur/presensi');
  });

  await t.test('halaman /pendaftaran memuat kelas dari basis data; tanda terima dari sesi', async () => {
    const hal = await api(srv.url, '/pendaftaran');
    assert.equal(hal.status, 200);
    assert.match(hal.teks, /Menjahit Dasar · sisa 30 tempat/);
    assert.doesNotMatch(hal.teks, /Kelas Draf/);
    assert.equal((await api(srv.url, '/pendaftaran/terkirim')).status, 302);
    // Satu formulir nyata: tanpa strip "keadaan contoh"; ?contoh= tidak lagi mengisi galat atau tanda terima palsu.
    assert.doesNotMatch(hal.teks, /keadaan contoh|\?contoh=/i);
    const contoh = await api(srv.url, '/pendaftaran?contoh=nik');
    assert.doesNotMatch(contoh.teks, /NIK harus 16 angka|330212281005001/);
    assert.equal((await api(srv.url, '/pendaftaran/terkirim?contoh=1')).status, 302);
    const r = await daftar(isian({ nama: 'Rina Wulandari' }));
    const terima = await api(srv.url, '/pendaftaran/terkirim', { cookie: r.cookie });
    assert.equal(terima.status, 200);
    assert.ok(terima.teks.includes(r.json.data.kode_peserta));
    assert.match(terima.teks, /28 Okt 2026, 12\.00 WIB/);
  });
});
