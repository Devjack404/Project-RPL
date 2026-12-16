// Uji lupa PIN (REQ-F06, keputusan sementara di luar G1, 11 Des 2026): Selektor membuka profil peserta,
// Pemuda sendiri mengetik PIN baru dua kali, PIN langsung menjadi PIN tetap, kunci login dibuka, audit tanpa PIN.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { adaDb, cfgUji, siapkanDb, jalankan, api, isian, SANDI_UJI } = require('./bantu');
const { periksaPin, adalahNik } = require('../services/pin');

test('periksaPin: 6 angka, tidak lemah, dan kedua kolom harus sama (tanpa basis data)', () => {
  assert.equal(periksaPin({ pin_baru: '583920', ulangi_pin: '583920' }), '583920');
  const galat = (body) => { try { periksaPin(body); return null; } catch (e) { return [e.status, e.kode, e.field, e.message]; } };
  for (const pin of ['', '58392', '5839201', 'abcdef', '58 392']) assert.deepEqual(galat({ pin_baru: pin, ulangi_pin: pin }).slice(0, 3), [400, 'ERR_VALIDATION', 'pin_baru'], pin);
  for (const pin of ['111111', '123456', '987654']) assert.deepEqual(galat({ pin_baru: pin, ulangi_pin: pin }).slice(0, 3), [400, 'ERR_VALIDATION', 'pin_baru'], pin);
  const beda = galat({ pin_baru: '583920', ulangi_pin: '583902' });
  assert.deepEqual(beda.slice(0, 3), [400, 'ERR_PIN_CONFIRMATION_MISMATCH', 'ulangi_pin']);
  assert.doesNotMatch(beda[3], /\d{6}/, 'pesan galat tidak memuat PIN');
  assert.equal(galat({ pin_baru: '583920' })[1], 'ERR_PIN_CONFIRMATION_MISMATCH');
  assert.equal(galat(null)[2], 'pin_baru');
});

test('adalahNik: 16 angka (boleh berspasi/strip) dianggap NIK', () => {
  assert.equal(adalahNik('3302122810050012'), true);
  assert.equal(adalahNik('3302 1228 1005 0012'), true);
  assert.equal(adalahNik('330212281005001'), false);
  assert.equal(adalahNik('DM-7K3Q9P'), false);
  assert.equal(adalahNik(undefined), false);
});

test('lupa PIN: Selektor membuka profil, Pemuda mengetik PIN baru (integrasi MariaDB)', { skip: !adaDb && 'DB_PASSWORD/DB_MIGRASI_PASSWORD belum diisi di .env' }, async (t) => {
  const db = await siapkanDb();
  const cfg = cfgUji();
  const srv = await jalankan(db.poolApp, cfg, () => new Date('2026-12-11T07:00:00.000Z'));
  t.after(async () => { await srv.tutup(); await db.tutup(); fs.rmSync(cfg.suratDir, { recursive: true, force: true }); });

  const q = (sql, p = []) => db.poolMigrasi.query(sql, p);
  const masukStaf = async (username) => (await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username, sandi: SANDI_UJI } })).cookie;
  const masukPemuda = (kode_peserta, pin) => api(srv.url, '/api/v1/auth/masuk-peserta', { method: 'POST', body: { kode_peserta, pin } });
  const ganti = (id, body, cookie) => api(srv.url, `/api/v1/peserta/${id}/pin`, { method: 'PUT', body, cookie });
  const selektor = await masukStaf('selektor');

  const form = isian({ kelas_id: 1, nama: 'Dewi Lestari', pin: '604281', tanggal_lahir: '2003-04-12', jenis_kelamin: 'P' });
  const daftar = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: form });
  assert.equal(daftar.status, 201, JSON.stringify(daftar.json));
  const kode = daftar.json.data.kode_peserta;
  const [{ peserta_id: id, nik_samaran: samaran }] = await q('SELECT peserta_id, nik_samaran FROM peserta WHERE kode_peserta = ?', [kode]);
  const PIN_BARU = '583920';

  let sesiLama;
  await t.test('keadaan awal: Pemuda masuk di satu HP, lalu lupa PIN sampai terkunci', async () => {
    const r = await masukPemuda(kode, '604281');
    assert.equal(r.status, 200);
    sesiLama = r.cookie;
    for (let i = 0; i < 5; i += 1) assert.equal((await masukPemuda(kode, '000111')).status, 401);
    const kunci = await masukPemuda(kode, '604281');
    assert.equal(kunci.status, 429);
    assert.match(kunci.json.error.message, /temui Selektor/);
  });

  await t.test('hanya Selektor yang boleh mengganti PIN; peserta tidak ada → 404', async () => {
    const body = { pin_baru: PIN_BARU, ulangi_pin: PIN_BARU };
    assert.equal((await ganti(id, body)).status, 401);
    for (const peran of ['instruktur', 'pengurus']) {
      const r = await ganti(id, body, await masukStaf(peran));
      assert.equal(r.status, 403, peran);
      assert.equal(r.json.error.code, 'ERR_FORBIDDEN_ROLE');
    }
    assert.equal((await ganti(id, body, sesiLama)).status, 401, 'Pemuda tidak bisa mengganti PIN sendiri lewat API');
    for (const lain of [999999, 'abc', 0]) {
      const r = await ganti(lain, body, selektor);
      assert.equal(r.status, 404, String(lain));
      assert.equal(r.json.error.code, 'ERR_NOT_FOUND');
    }
  });

  await t.test('isian salah ditolak dan PIN lama tidak berubah', async () => {
    const sebelum = (await q('SELECT pin_hash FROM peserta WHERE peserta_id = ?', [id]))[0].pin_hash;
    const beda = await ganti(id, { pin_baru: PIN_BARU, ulangi_pin: '583902' }, selektor);
    assert.equal(beda.status, 400);
    assert.equal(beda.json.error.code, 'ERR_PIN_CONFIRMATION_MISMATCH');
    assert.equal(beda.json.error.field, 'ulangi_pin');
    for (const [pin, field] of [['12345', 'pin_baru'], ['123456', 'pin_baru'], ['abcdef', 'pin_baru']]) {
      const r = await ganti(id, { pin_baru: pin, ulangi_pin: pin }, selektor);
      assert.equal(r.status, 400, pin);
      assert.equal(r.json.error.field, field);
    }
    assert.equal((await q('SELECT pin_hash FROM peserta WHERE peserta_id = ?', [id]))[0].pin_hash, sebelum);
    assert.equal((await q("SELECT COUNT(*) AS n FROM audit_log WHERE aksi = 'GANTI_PIN'"))[0].n, 0);
  });

  await t.test('PIN baru langsung menjadi PIN tetap, kunci dibuka, sesi lama berakhir', async () => {
    const r = await ganti(id, { pin_baru: PIN_BARU, ulangi_pin: PIN_BARU }, selektor);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual({ ...r.json.data, diganti_pada: undefined },
      { peserta_id: id, nama: 'Dewi Lestari', kode_peserta: kode, diganti_pada: undefined, kunci_dibuka: true });
    assert.doesNotMatch(JSON.stringify(r.json), new RegExp(PIN_BARU), 'jawaban tidak memuat PIN');

    const [{ pin_hash: hash }] = await q('SELECT pin_hash FROM peserta WHERE peserta_id = ?', [id]);
    assert.match(hash, /^\$argon2id\$/);
    assert.ok(!hash.includes(PIN_BARU));

    // Sesi Pemuda yang dibuka dengan PIN lama ikut berakhir.
    assert.equal((await api(srv.url, '/api/v1/pemuda/saya', { cookie: sesiLama })).status, 401);
    // Kunci 5× salah sudah dibuka: PIN baru langsung bisa dipakai, tanpa menunggu 15 menit dan tanpa wajib ganti.
    const masuk = await masukPemuda(kode, PIN_BARU);
    assert.equal(masuk.status, 200, JSON.stringify(masuk.json));
    const saya = await api(srv.url, '/api/v1/pemuda/saya', { cookie: masuk.cookie });
    assert.equal(saya.status, 200);
    assert.equal((await masukPemuda(kode, '604281')).status, 401, 'PIN lama tidak berlaku lagi');
  });

  await t.test('audit GANTI_PIN mencatat Selektor dan peserta, tanpa PIN', async () => {
    const rows = await q("SELECT * FROM audit_log WHERE aksi = 'GANTI_PIN'");
    assert.equal(rows.length, 1);
    const a = rows[0];
    assert.equal(a.aktor, 'STAF');
    assert.equal(Number(a.pengguna_id), db.staf.selektor);
    assert.equal(a.entitas, 'PESERTA');
    assert.equal(Number(a.entitas_id), id);
    assert.equal(a.nilai_sebelum, null);
    assert.equal(a.nilai_sesudah, null);
    const semua = JSON.stringify(await q('SELECT * FROM audit_log'), (k, v) => (typeof v === 'bigint' ? String(v) : v));
    assert.ok(!semua.includes(PIN_BARU) && !semua.includes('604281'), 'tidak ada PIN di audit');
  });

  await t.test('halaman cari dan profil: hanya Selektor, NIK hanya samaran, NIK tidak lewat URL', async () => {
    const tamu = await fetch(srv.url + '/selektor/peserta', { redirect: 'manual' });
    assert.equal(tamu.status, 302);
    assert.match(tamu.headers.get('location'), /^\/staf\/masuk\?ke=/);
    assert.equal((await api(srv.url, '/selektor/peserta', { cookie: await masukStaf('instruktur') })).status, 403);
    assert.equal((await api(srv.url, `/selektor/peserta/${id}`, { cookie: await masukStaf('pengurus') })).status, 403);

    const kosong = await api(srv.url, '/selektor/peserta', { cookie: selektor });
    assert.equal(kosong.status, 200);
    assert.match(kosong.teks, /Peserta lupa PIN\?/);

    const nama = await api(srv.url, '/selektor/peserta?q=dewi', { cookie: selektor });
    assert.match(nama.teks, /1 peserta ditemukan/);
    assert.match(nama.teks, new RegExp(`href="/selektor/peserta/${id}\\?dari=`));
    assert.match(nama.teks, new RegExp(samaran));
    const kodeKecil = await api(srv.url, `/selektor/peserta?q=${kode.slice(3).toLowerCase()}`, { cookie: selektor });
    assert.match(kodeKecil.teks, /1 peserta ditemukan/);
    assert.match((await api(srv.url, '/selektor/peserta?q=de', { cookie: selektor })).teks, /minimal 3 huruf/);
    assert.match((await api(srv.url, '/selektor/peserta?q=zzzz', { cookie: selektor })).teks, /Tidak ada peserta yang cocok/);
    // Wildcard LIKE diketik apa adanya.
    assert.match((await api(srv.url, '/selektor/peserta?q=dew%25i', { cookie: selektor })).teks, /Tidak ada peserta yang cocok/);

    // NIK di URL dibuang; NIK lewat formulir POST dicocokkan via HMAC dan tidak dikembalikan ke halaman.
    const lewatUrl = await api(srv.url, `/selektor/peserta?q=${form.nik}`, { cookie: selektor });
    assert.equal(lewatUrl.status, 303);
    assert.equal(lewatUrl.headers.get('location'), '/selektor/peserta');
    const kirimForm = (qq) => fetch(srv.url + '/selektor/peserta', {
      method: 'POST', redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: selektor },
      body: new URLSearchParams({ q: qq }),
    });
    const nik = await kirimForm(form.nik);
    const teksNik = await nik.text();
    assert.equal(nik.status, 200);
    assert.match(teksNik, /1 peserta ditemukan/);
    assert.ok(!teksNik.includes(form.nik), 'NIK utuh tidak tampil');
    assert.match(teksNik, new RegExp(`href="/selektor/peserta/${id}"`), 'tautan tanpa NIK');
    const namaPost = await kirimForm('Dewi');
    assert.equal(namaPost.status, 303);
    assert.equal(namaPost.headers.get('location'), '/selektor/peserta?q=Dewi');

    const profil = await api(srv.url, `/selektor/peserta/${id}?dari=/selektor/peserta%3Fq%3Ddewi`, { cookie: selektor });
    assert.equal(profil.status, 200);
    assert.match(profil.teks, /Dewi Lestari/);
    assert.match(profil.teks, new RegExp(samaran));
    assert.match(profil.teks, /12 Apr 2003/);
    assert.match(profil.teks, /Ganti PIN/);
    assert.match(profil.teks, /Terakhir diganti/);
    assert.match(profil.teks, /href="\/selektor\/peserta\?q=dewi"/, 'tombol kembali ke hasil cari');
    assert.ok(!profil.teks.includes(form.nik), 'NIK utuh tidak tampil di profil');
    assert.equal((await q("SELECT COUNT(*) AS n FROM audit_log WHERE aksi = 'LIHAT_NIK'"))[0].n, 0, 'profil tidak membuka NIK');
    const asing = await api(srv.url, `/selektor/peserta/${id}?dari=https://contoh.com`, { cookie: selektor });
    assert.match(asing.teks, /href="\/selektor\/peserta" aria-label="Kembali"/);
    assert.equal((await api(srv.url, '/selektor/peserta/999999', { cookie: selektor })).status, 404);
  });

  await t.test('navigasi: tombol Ganti PIN Selektor menuju halaman nyata; halaman masuk Pemuda: "Lupa PIN? Temui Selektor"', async () => {
    const antrean = await api(srv.url, '/selektor/antrean', { cookie: selektor });
    assert.match(antrean.teks, /href="\/selektor\/peserta"/);
    assert.doesNotMatch(antrean.teks, /href="#"[^>]*>\s*<span class="nav-indicator">/);
    assert.doesNotMatch(antrean.teks, /Reset PIN/);
    const [{ pendaftaran_id: pid }] = await q('SELECT pendaftaran_id FROM pendaftaran WHERE peserta_id = ?', [id]);
    const detail = await api(srv.url, `/selektor/antrean/${pid}`, { cookie: selektor });
    assert.match(detail.teks, new RegExp(`href="/selektor/peserta/${id}\\?dari=`));
    const detailPengurus = await api(srv.url, `/selektor/antrean/${pid}`, { cookie: await masukStaf('pengurus') });
    assert.doesNotMatch(detailPengurus.teks, /ganti PIN/);
    const masuk = await api(srv.url, '/pemuda/masuk');
    assert.match(masuk.teks, /Lupa PIN\? Temui Selektor/);
  });
});
