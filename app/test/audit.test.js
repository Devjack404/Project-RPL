// Uji jejak audit untuk Pengurus inti (REQ-D05, T24): hanya Pengurus inti, hanya baca, tanpa NIK utuh,
// filter jenis + tanggal (zona desa), dan halaman berikutnya (keyset).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { adaDb, cfgUji, siapkanDb, jalankan, api, isian, SANDI_UJI } = require('./bantu');
const { bacaFilter, tampilNilai, awalHari, PER_HALAMAN } = require('../services/audit');

test('bacaFilter: isian salah diabaikan, tanggal terbalik ditukar (tanpa basis data)', () => {
  assert.deepEqual(bacaFilter({}), { jenis: '', dari: '', sampai: '', sebelum: '' });
  assert.deepEqual(bacaFilter({ jenis: 'pin', dari: '2026-12-11', sampai: '2026-12-01', sebelum: '42' }),
    { jenis: 'pin', dari: '2026-12-01', sampai: '2026-12-11', sebelum: '42' });
  assert.deepEqual(bacaFilter({ jenis: 'toString', dari: '2026-02-30', sampai: '11/12/2026', sebelum: '1 OR 1=1' }),
    { jenis: '', dari: '', sampai: '', sebelum: '' });
  assert.equal(bacaFilter({ jenis: ['pin'] }).jenis, '');
});

test('tampilNilai dan awalHari', () => {
  assert.equal(tampilNilai('DITOLAK'), 'Ditolak');
  assert.equal(tampilNilai('74.90'), '74,90');
  assert.equal(tampilNilai(null), null);
  assert.equal(tampilNilai('SKHP/DM/2027/0001'), 'SKHP/DM/2027/0001');
  assert.equal(awalHari('2026-12-11', 'Asia/Jakarta').toISOString(), '2026-12-10T17:00:00.000Z');
  assert.equal(awalHari('2026-12-11', 'Asia/Jayapura').toISOString(), '2026-12-10T15:00:00.000Z');
});

test('jejak audit Pengurus inti (integrasi MariaDB)', { skip: !adaDb && 'DB_PASSWORD/DB_MIGRASI_PASSWORD belum diisi di .env' }, async (t) => {
  const db = await siapkanDb();
  const cfg = cfgUji();
  // 11 Des 2026 14.00 WIB
  const srv = await jalankan(db.poolApp, cfg, () => new Date('2026-12-11T07:00:00.000Z'));
  t.after(async () => { await srv.tutup(); await db.tutup(); fs.rmSync(cfg.suratDir, { recursive: true, force: true }); });

  const q = (sql, p = []) => db.poolMigrasi.query(sql, p);
  const masukStaf = async (username) => (await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username, sandi: SANDI_UJI } })).cookie;
  const [pengurus, selektor, instruktur] = await Promise.all(['pengurus', 'selektor', 'instruktur'].map(masukStaf));

  // Kejadian nyata: pendaftaran publik, Selektor membuka NIK lalu menolak, lalu mengganti PIN.
  const form = isian({ kelas_id: 1, nama: 'Wulan Sari', pin: '604281', tanggal_lahir: '2002-03-15', jenis_kelamin: 'P' });
  const daftar = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: form });
  assert.equal(daftar.status, 201, JSON.stringify(daftar.json));
  const [{ pendaftaran_id: pid, peserta_id: sid, kode_peserta: kode }] = await q(
    `SELECT d.pendaftaran_id, p.peserta_id, p.kode_peserta FROM pendaftaran d JOIN peserta p ON p.peserta_id = d.peserta_id
      WHERE p.kode_peserta = ?`, [daftar.json.data.kode_peserta]);
  assert.equal((await api(srv.url, `/selektor/antrean/${pid}`, { cookie: selektor })).status, 200);
  const tolak = await api(srv.url, `/api/v1/seleksi/${pid}`, { method: 'PATCH', cookie: selektor,
    body: { keputusan: 'TOLAK', alasan_penolakan: 'Domisili di luar wilayah desa yang dilayani' } });
  assert.equal(tolak.status, 200, JSON.stringify(tolak.json));
  const ganti = await api(srv.url, `/api/v1/peserta/${sid}/pin`, { method: 'PUT', cookie: selektor, body: { pin_baru: '583920', ulangi_pin: '583920' } });
  assert.equal(ganti.status, 200, JSON.stringify(ganti.json));

  await t.test('hanya Pengurus inti: tanpa login → /staf/masuk, Selektor dan Instruktur → 403', async () => {
    const tamu = await api(srv.url, '/pengurus/audit');
    assert.equal(tamu.status, 302);
    assert.match(tamu.headers.get('location'), /^\/staf\/masuk\?ke=/);
    assert.equal((await api(srv.url, '/pengurus/audit', { cookie: selektor })).status, 403);
    assert.equal((await api(srv.url, '/pengurus/audit', { cookie: instruktur })).status, 403);
    const ok = await api(srv.url, '/pengurus/audit', { cookie: pengurus });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('cache-control'), 'no-store');
  });

  await t.test('REQ-D05: semua aksi tampil terbaru dulu, dengan pelaku, perubahan, dan alasan', async () => {
    const { teks } = await api(srv.url, '/pengurus/audit', { cookie: pengurus });
    const urut = ['Mengganti PIN peserta', 'Menolak pendaftaran', 'Membuka NIK utuh', 'Mendaftar sendiri'].map((s) => teks.indexOf(s));
    assert.ok(urut.every((i) => i > 0), JSON.stringify(urut));
    assert.deepEqual([...urut].sort((a, b) => a - b), urut, 'terbaru di atas');
    assert.match(teks, /Sri Wahyuni <span class="text-on-surface-variant">· Selektor/);
    assert.match(teks, /Menunggu seleksi<\/span>.*?<strong class="font-medium">Ditolak<\/strong>/s);
    assert.match(teks, /Alasan: Domisili di luar wilayah desa yang dilayani/);
    assert.ok(teks.includes(kode), 'kode peserta tampil sebagai rujukan');
    assert.match(teks, /11 Des 2026, 14\.00 WIB/);
    assert.ok(!/\b(DAFTAR|GANTI_PIN|LIHAT_NIK|DITOLAK)\b/.test(teks.replace(/<[^>]*>/g, ' ')), 'kode mentah tidak tampil');
    // Navigasi: tujuan Audit ada di rail Pengurus dan sebagai aksi HP di Antrean.
    assert.match(teks, /href="\/pengurus\/audit"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/pengurus\/audit"/);
    const antrean = await api(srv.url, '/selektor/antrean', { cookie: pengurus });
    assert.ok(antrean.teks.includes('href="/pengurus/audit"'));
    const antreanSelektor = await api(srv.url, '/selektor/antrean', { cookie: selektor });
    assert.ok(!antreanSelektor.teks.includes('/pengurus/audit'), 'Selektor tidak diberi tautan audit');
  });

  await t.test('REQ-N01: NIK utuh tidak pernah tampil di halaman audit', async () => {
    const { teks } = await api(srv.url, '/pengurus/audit', { cookie: pengurus });
    assert.ok(!teks.includes(form.nik));
    assert.doesNotMatch(teks, /\d{16}/);
  });

  await t.test('filter jenis dan tanggal (zona desa); isian ngawur diabaikan', async () => {
    // Baris nilai yang datanya tidak ditemukan tetap tampil dengan rujukan nomor (tidak hilang dari jejak).
    await q(`INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
             VALUES ('STAF', ?, 'EVALUASI_PRAKTIK', 999, 'UBAH_NILAI', '74.90', '80.00', 'Salah ketik', '2026-12-11 06:30:00')`, [db.staf.instruktur]);
    const nilai = await api(srv.url, '/pengurus/audit?jenis=nilai', { cookie: pengurus });
    assert.match(nilai.teks, /1 catatan sesuai filter/);
    assert.match(nilai.teks, /Mengubah nilai praktik/);
    assert.match(nilai.teks, /74,90.*?80,00/s);
    assert.match(nilai.teks, /Data #999/);
    assert.match(nilai.teks, /Yuliani Kartika <span class="text-on-surface-variant">· Instruktur/);
    const pin = await api(srv.url, '/pengurus/audit?jenis=pin', { cookie: pengurus });
    assert.match(pin.teks, /1 catatan sesuai filter/);
    assert.match(pin.teks, /Mengganti PIN peserta/);
    assert.doesNotMatch(pin.teks, /Menolak pendaftaran/);
    // 11 Des 14.00 WIB masuk "11 Des" walau di UTC masih 11 Des 07.00; tidak masuk "sampai 10 Des".
    const hari = await api(srv.url, '/pengurus/audit?jenis=pendaftaran&dari=2026-12-11&sampai=2026-12-11', { cookie: pengurus });
    assert.match(hari.teks, /3 catatan sesuai filter/);
    const kemarin = await api(srv.url, '/pengurus/audit?jenis=pendaftaran&sampai=2026-12-10', { cookie: pengurus });
    assert.doesNotMatch(kemarin.teks, /Menolak pendaftaran/);
    const ngawur = await api(srv.url, '/pengurus/audit?jenis=x&dari=kemarin&sebelum=abc', { cookie: pengurus });
    assert.equal(ngawur.status, 200);
    assert.doesNotMatch(ngawur.teks, /sesuai filter/);
  });

  await t.test('halaman berikutnya: 50 per halaman, tanpa baris dobel', async () => {
    const waktu = '2026-12-11 06:00:00';
    for (let i = 0; i < PER_HALAMAN + 5; i += 1) {
      await q(`INSERT INTO audit_log (aktor, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, waktu_aksi)
               VALUES ('SISTEM', 'KELAS', 1, 'KUOTA_PENUH', 'DIBUKA', 'KUOTA_PENUH', ?)`, [waktu]);
    }
    const [{ n }] = await q('SELECT COUNT(*) AS n FROM audit_log');
    const ids = (teks) => [...teks.matchAll(/data-audit="(\d+)"/g)].map((m) => m[1]);
    const satu = await api(srv.url, '/pengurus/audit', { cookie: pengurus });
    assert.equal(ids(satu.teks).length, PER_HALAMAN);
    assert.match(satu.teks, new RegExp(`${Number(n)} catatan`));
    const lanjut = satu.teks.match(/href="(\/pengurus\/audit\?sebelum=\d+)"/);
    assert.ok(lanjut, 'tautan "Lihat yang lebih lama" ada');
    const dua = await api(srv.url, lanjut[1], { cookie: pengurus });
    const semua = [...ids(satu.teks), ...ids(dua.teks)];
    assert.equal(new Set(semua).size, semua.length, 'tanpa dobel');
    assert.ok(Number(ids(dua.teks)[0]) < Number(ids(satu.teks).at(-1)));
    assert.match(dua.teks, /Kembali ke terbaru/);
  });

  await t.test('halaman ini hanya membaca: jumlah baris audit tidak bertambah saat dibuka', async () => {
    const [{ n: sebelum }] = await q('SELECT COUNT(*) AS n FROM audit_log');
    await api(srv.url, '/pengurus/audit?jenis=nilai', { cookie: pengurus });
    const [{ n: sesudah }] = await q('SELECT COUNT(*) AS n FROM audit_log');
    assert.equal(Number(sesudah), Number(sebelum));
  });
});
