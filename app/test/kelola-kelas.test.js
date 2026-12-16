// Uji kelola kelas dan jadwal (REQ-F11, UC-04, P-5) dan state machine KelasPelatihan G2 (Gambar 6.9):
// DRAF → buka() [10 sesi] → DIBUKA → mulai() [tanggal_mulai tiba, tolak otomatis DIAJUKAN] → BERJALAN
// → selesaikan() [sesi ke-10 lewat, presensi 10 sesi lengkap] → SELESAI. Semua perubahan tercatat di AUDIT_LOG.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { adaDb, cfgUji, siapkanDb, jalankan, api, isian, SANDI_UJI } = require('./bantu');
const { bersihkan, ALASAN_KELAS_MULAI } = require('../services/kelola-kelas');
const { dariZona, jamDiZona } = require('../lib/waktu');

const TANGGAL_SESI = ['2027-01-04', '2027-01-07', '2027-01-11', '2027-01-14', '2027-01-18',
  '2027-01-21', '2027-01-25', '2027-01-28', '2027-02-01', '2027-02-04'];
const sesi = (n) => TANGGAL_SESI.slice(0, n).map((tanggal, i) => ({
  nomor_sesi: i + 1, tanggal, jam_mulai: '08:00', jam_selesai: '11:00', durasi_jp: 4, topik: `Topik ${i + 1}`,
}));
const kelasBaru = (instrukturId, ubah = {}) => ({
  nama_kelas: 'Anyaman Bambu', jenis_keterampilan: 'Kerajinan', deskripsi: 'Membuat keranjang dan tampah dari bambu.',
  tanggal_mulai: '2027-01-04', tanggal_selesai: '2027-02-10', kuota_maks: 25, instruktur_id: instrukturId, sesi: sesi(3), ...ubah,
});

test('waktu zona desa: jam dinding WIB/WIT ↔ UTC', () => {
  assert.equal(dariZona('2027-01-04', '08:00', 'Asia/Jakarta').toISOString(), '2027-01-04T01:00:00.000Z');
  assert.equal(dariZona('2027-01-04', '08:00', 'Asia/Jayapura').toISOString(), '2027-01-03T23:00:00.000Z');
  assert.equal(jamDiZona(new Date('2027-01-04T04:30:00Z'), 'Asia/Jakarta'), '11:30');
});

test('bersihkan: REQ-F11 kuota di atas 30 ditolak; isian sesi diperiksa (tanpa basis data)', () => {
  const zona = 'Asia/Jakarta';
  const galat = (body) => { try { bersihkan(body, { zona }); return null; } catch (e) { return e; } };
  const ok = bersihkan(kelasBaru(7, { kuota_maks: '30', sesi: sesi(10) }), { zona });
  assert.equal(ok.kelas.kuota_maks, 30);
  assert.equal(ok.sesi.length, 10);
  assert.equal(ok.sesi[0].mulai.toISOString(), '2027-01-04T01:00:00.000Z');

  const e31 = galat(kelasBaru(7, { kuota_maks: 31 }));
  assert.equal(e31.status, 400);
  assert.equal(e31.kode, 'ERR_VALIDATION');
  assert.match(e31.fields.kuota_maks, /paling banyak 30/);
  assert.ok(galat(kelasBaru(7, { kuota_maks: 0 })).fields.kuota_maks);
  assert.ok(galat(kelasBaru(7, { kuota_maks: 2.5 })).fields.kuota_maks);

  const kosong = galat({});
  for (const k of ['nama_kelas', 'jenis_keterampilan', 'tanggal_mulai', 'tanggal_selesai', 'kuota_maks', 'instruktur_id']) {
    assert.ok(kosong.fields[k], k);
  }
  assert.ok(galat(kelasBaru(7, { tanggal_selesai: '2027-01-01' })).fields.tanggal_selesai, 'selesai sebelum mulai');
  assert.ok(galat(kelasBaru(7, { nama_kelas: 'Kelas 3302122810050012' })).fields.nama_kelas, '16 angka berurutan ditolak');

  const s = sesi(3);
  s[1] = { ...s[1], jam_selesai: '07:00' };
  s[2] = { ...s[2], tanggal: '2027-03-01' };
  const eSesi = galat(kelasBaru(7, { sesi: s }));
  assert.ok(eSesi.fields['sesi.2.jam_selesai']);
  assert.ok(eSesi.fields['sesi.3.tanggal'], 'di luar tanggal kelas');
  const terbalik = sesi(2);
  terbalik[1] = { ...terbalik[1], tanggal: '2027-01-04', jam_mulai: '10:00', jam_selesai: '12:00' };
  assert.match(galat(kelasBaru(7, { sesi: terbalik })).fields['sesi.2.tanggal'], /setelah sesi 1/);
  assert.ok(galat(kelasBaru(7, { sesi: [...sesi(1), ...sesi(1)] })).fields.sesi, 'nomor dobel');
  assert.ok(galat(kelasBaru(7, { sesi: sesi(10).concat(sesi(1)) })).fields.sesi, 'lebih dari 10');
});

test('kelola kelas dan jadwal (integrasi MariaDB)', { skip: !adaDb && 'DB_PASSWORD/DB_MIGRASI_PASSWORD belum diisi di .env' }, async (t) => {
  const db = await siapkanDb();
  const cfg = cfgUji();
  let sekarang = new Date('2026-12-16T03:00:00.000Z'); // 16 Des 2026 10.00 WIB
  const srv = await jalankan(db.poolApp, cfg, () => sekarang);
  t.after(async () => { await srv.tutup(); await db.tutup(); fs.rmSync(cfg.suratDir, { recursive: true, force: true }); });

  const q = (sql, p = []) => db.poolMigrasi.query(sql, p);
  const masuk = async (username) => (await api(srv.url, '/api/v1/auth/masuk', { method: 'POST', body: { username, sandi: SANDI_UJI } })).cookie;
  const [pengurus, selektor, instruktur] = await Promise.all(['pengurus', 'selektor', 'instruktur'].map(masuk));
  const audit = async (id) => q("SELECT aktor, pengguna_id, aksi, nilai_sebelum, nilai_sesudah, alasan FROM audit_log WHERE entitas = 'KELAS' AND entitas_id = ? ORDER BY audit_id", [id]);
  const statusKelas = async (id) => (await q('SELECT status_kelas FROM kelas_pelatihan WHERE kelas_id = ?', [id]))[0].status_kelas;
  let id;

  await t.test('hanya Pengurus inti: halaman dan API', async () => {
    const tamu = await api(srv.url, '/pengurus/kelas');
    assert.equal(tamu.status, 302);
    assert.match(tamu.headers.get('location'), /^\/masuk\?ke=/);
    for (const c of [selektor, instruktur]) {
      assert.equal((await api(srv.url, '/pengurus/kelas', { cookie: c })).status, 403);
      assert.equal((await api(srv.url, '/pengurus/kelas/baru', { cookie: c })).status, 403);
      const r = await api(srv.url, '/api/v1/kelas', { method: 'POST', cookie: c, body: kelasBaru(db.staf.instruktur) });
      assert.equal(r.status, 403);
      assert.equal(r.json.error.code, 'ERR_FORBIDDEN_ROLE');
      assert.equal((await api(srv.url, '/api/v1/kelas/1/mulai', { method: 'POST', cookie: c, body: {} })).status, 403);
    }
    assert.equal((await api(srv.url, '/api/v1/kelas', { method: 'POST', body: kelasBaru(db.staf.instruktur) })).status, 401);
    const ok = await api(srv.url, '/pengurus/kelas', { cookie: pengurus });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('cache-control'), 'no-store');
    assert.ok(ok.teks.includes('Menjahit Dasar'));
    assert.match(ok.teks, /href="\/pengurus\/kelas"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/pengurus\/kelas"/);
    assert.equal((await api(srv.url, '/pengurus/kelas/baru', { cookie: pengurus })).status, 200);
  });

  await t.test('REQ-F11 kriteria (2) dan (3): kuota > 30 dan Instruktur bukan INSTRUKTUR ditolak', async () => {
    const k31 = await api(srv.url, '/api/v1/kelas', { method: 'POST', cookie: pengurus, body: kelasBaru(db.staf.instruktur, { kuota_maks: 31 }) });
    assert.equal(k31.status, 400);
    assert.equal(k31.json.error.code, 'ERR_VALIDATION');
    assert.ok(k31.json.error.fields.kuota_maks);
    const bukan = await api(srv.url, '/api/v1/kelas', { method: 'POST', cookie: pengurus, body: kelasBaru(db.staf.selektor) });
    assert.equal(bukan.status, 400);
    assert.equal(bukan.json.error.field, 'instruktur_id');
    const [{ n }] = await q("SELECT COUNT(*) n FROM kelas_pelatihan WHERE nama_kelas = 'Anyaman Bambu'");
    assert.equal(Number(n), 0, 'tidak ada kelas yang tersimpan');
  });

  await t.test('buat kelas → DRAF, tidak tampil ke publik; audit BUAT_KELAS + ATUR_SESI', async () => {
    const r = await api(srv.url, '/api/v1/kelas', { method: 'POST', cookie: pengurus, body: kelasBaru(db.staf.instruktur) });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.data.status_kelas, 'DRAF');
    assert.equal(r.json.data.jumlah_sesi, 3);
    id = r.json.data.kelas_id;
    const [s1] = await q('SELECT waktu_mulai, waktu_selesai, durasi_jp, keterangan FROM sesi_pelatihan WHERE kelas_id = ? AND nomor_sesi = 1', [id]);
    assert.equal(String(s1.waktu_mulai).slice(0, 16), '2027-01-04 01:00', 'disimpan UTC');
    assert.equal(s1.keterangan, 'Topik 1');
    const a = await audit(id);
    assert.deepEqual(a.map((x) => x.aksi), ['BUAT_KELAS', 'ATUR_SESI', 'ATUR_SESI', 'ATUR_SESI']);
    assert.ok(a.every((x) => x.aktor === 'STAF' && x.pengguna_id === db.staf.pengurus));
    assert.match(a[1].nilai_sesudah, /^Sesi 1: 4 Jan 2027, 08\.00–11\.00, 4 JP · Topik 1$/);
    const publik = await api(srv.url, '/api/v1/kelas');
    assert.ok(!publik.json.data.some((k) => k.id === id), 'DRAF tidak tampil');
    assert.equal((await api(srv.url, `/kelas/${id}`)).status, 404);
    const hal = await api(srv.url, `/pengurus/kelas/${id}`, { cookie: pengurus });
    assert.equal(hal.status, 200);
    assert.match(hal.teks, /Baru 3 dari 10 sesi terjadwal/);
    assert.match(hal.teks, /data-operasi="buka"/);
    assert.match(hal.teks, /value="2027-01-04"/);
    assert.match(hal.teks, /value="08:00"/);
  });

  await t.test('REQ-F11 kriteria (1): kelas tidak bisa DIBUKA sebelum 10 sesi lengkap', async () => {
    const r = await api(srv.url, `/api/v1/kelas/${id}/buka`, { method: 'POST', cookie: pengurus, body: {} });
    assert.equal(r.status, 422);
    assert.equal(r.json.error.code, 'ERR_SESSIONS_INCOMPLETE');
    assert.equal(await statusKelas(id), 'DRAF');
    // Operasi yang tidak dikenal dan kelas yang tidak ada.
    assert.equal((await api(srv.url, `/api/v1/kelas/${id}/batalkan`, { method: 'POST', cookie: pengurus, body: {} })).status, 404);
    assert.equal((await api(srv.url, '/api/v1/kelas/999999/buka', { method: 'POST', cookie: pengurus, body: {} })).status, 404);
    assert.equal((await api(srv.url, '/api/v1/kelas/999999', { method: 'PUT', cookie: pengurus, body: kelasBaru(db.staf.instruktur) })).status, 404);
    assert.equal((await api(srv.url, '/pengurus/kelas/999999', { cookie: pengurus })).status, 404);
  });

  await t.test('ubah saat DRAF: lengkapi 10 sesi, ubah kuota; tiap perubahan satu baris audit; simpan ulang tanpa perubahan → 0', async () => {
    const sebelum = (await audit(id)).length;
    const body = kelasBaru(db.staf.instruktur, { kuota_maks: 20, sesi: sesi(10) });
    const r = await api(srv.url, `/api/v1/kelas/${id}`, { method: 'PUT', cookie: pengurus, body });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.data.perubahan, 8, '1 kolom + 7 sesi baru');
    const baru = (await audit(id)).slice(sebelum);
    assert.deepEqual(baru.map((x) => x.aksi), ['UBAH_KELAS', ...Array(7).fill('ATUR_SESI')]);
    assert.equal(baru[0].nilai_sebelum, 'Kuota: 25');
    assert.equal(baru[0].nilai_sesudah, 'Kuota: 20');
    const ulang = await api(srv.url, `/api/v1/kelas/${id}`, { method: 'PUT', cookie: pengurus, body });
    assert.equal(ulang.json.data.perubahan, 0);
    assert.equal((await audit(id)).length, sebelum + 8);
    // Mengosongkan sesi saat DRAF boleh (HAPUS_SESI), lalu dikembalikan.
    const hapus = await api(srv.url, `/api/v1/kelas/${id}`, { method: 'PUT', cookie: pengurus, body: { ...body, sesi: sesi(9) } });
    assert.equal(hapus.json.data.jumlah_sesi, 9);
    assert.equal((await audit(id)).at(-1).aksi, 'HAPUS_SESI');
    await api(srv.url, `/api/v1/kelas/${id}`, { method: 'PUT', cookie: pengurus, body });
  });

  await t.test('buka(): DRAF → DIBUKA, tampil ke publik; buka ulang → 409', async () => {
    const r = await api(srv.url, `/api/v1/kelas/${id}/buka`, { method: 'POST', cookie: pengurus, body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.data, { kelas_id: id, status_sebelum: 'DRAF', status_kelas: 'DIBUKA', ditolak_otomatis: 0 });
    const a = (await audit(id)).at(-1);
    assert.deepEqual([a.aksi, a.nilai_sebelum, a.nilai_sesudah], ['BUKA_KELAS', 'DRAF', 'DIBUKA']);
    assert.ok((await api(srv.url, '/api/v1/kelas')).json.data.some((k) => k.id === id));
    const lagi = await api(srv.url, `/api/v1/kelas/${id}/buka`, { method: 'POST', cookie: pengurus, body: {} });
    assert.equal(lagi.status, 409);
    assert.equal(lagi.json.error.code, 'ERR_INVALID_TRANSITION');
    const selesai = await api(srv.url, `/api/v1/kelas/${id}/selesaikan`, { method: 'POST', cookie: pengurus, body: {} });
    assert.equal(selesai.json.error.code, 'ERR_INVALID_TRANSITION', 'DIBUKA tidak bisa langsung SELESAI');
  });

  await t.test('setelah DIBUKA: kuota terkunci, jadwal tetap 10 sesi, data lain boleh diubah', async () => {
    const dasar = kelasBaru(db.staf.instruktur, { kuota_maks: 20, sesi: sesi(10) });
    const kuota = await api(srv.url, `/api/v1/kelas/${id}`, { method: 'PUT', cookie: pengurus, body: { ...dasar, kuota_maks: 30 } });
    assert.equal(kuota.status, 409);
    assert.equal(kuota.json.error.code, 'ERR_CLASS_LOCKED');
    assert.equal(kuota.json.error.field, 'kuota_maks');
    const kurang = await api(srv.url, `/api/v1/kelas/${id}`, { method: 'PUT', cookie: pengurus, body: { ...dasar, sesi: sesi(9) } });
    assert.equal(kurang.status, 422);
    assert.equal(kurang.json.error.code, 'ERR_SESSIONS_INCOMPLETE');
    const geser = sesi(10);
    geser[4] = { ...geser[4], jam_mulai: '13:00', jam_selesai: '16:00' };
    const ok = await api(srv.url, `/api/v1/kelas/${id}`, { method: 'PUT', cookie: pengurus,
      body: { ...dasar, instruktur_id: db.staf.instruktur2, sesi: geser } });
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.equal(ok.json.data.perubahan, 2);
    const [ubahIns, ubahSesi] = (await audit(id)).slice(-2);
    assert.equal(ubahIns.nilai_sebelum, 'Instruktur: Yuliani Kartika');
    assert.equal(ubahIns.nilai_sesudah, 'Instruktur: Bambang Sutrisno');
    assert.match(ubahSesi.nilai_sebelum, /^Sesi 5: 18 Jan 2027, 08\.00–11\.00/);
    assert.match(ubahSesi.nilai_sesudah, /^Sesi 5: 18 Jan 2027, 13\.00–16\.00/);
  });

  let disetujui; let menunggu;
  await t.test('mulai(): belum tanggal mulai → 409 ERR_TOO_EARLY', async () => {
    const d1 = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: isian({ kelas_id: id, nama: 'Raka Pratama' }) });
    const d2 = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: isian({ kelas_id: id, nama: 'Nia Lestari', jenis_kelamin: 'P', tanggal_lahir: '2003-04-12' }) });
    assert.equal(d1.status, 201, JSON.stringify(d1.json));
    assert.equal(d2.status, 201, JSON.stringify(d2.json));
    disetujui = d1.json.data.pendaftaran_id;
    menunggu = d2.json.data.pendaftaran_id;
    assert.equal((await api(srv.url, `/api/v1/seleksi/${disetujui}`, { method: 'PATCH', cookie: selektor, body: { keputusan: 'SETUJUI' } })).status, 200);

    sekarang = new Date('2027-01-03T16:59:00.000Z'); // 3 Jan 23.59 WIB
    const r = await api(srv.url, `/api/v1/kelas/${id}/mulai`, { method: 'POST', cookie: pengurus, body: {} });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'ERR_TOO_EARLY');
    assert.match(r.json.error.message, /4 Jan 2027/);
    assert.equal(await statusKelas(id), 'DIBUKA');
    const hal = await api(srv.url, `/pengurus/kelas/${id}`, { cookie: pengurus });
    assert.match(hal.teks, /data-operasi="mulai"/);
    assert.match(hal.teks, /baru bisa dimulai pada tanggal mulai/);
  });

  await t.test('mulai(): DIBUKA → BERJALAN; pendaftar DIAJUKAN ditolak otomatis oleh SISTEM (G2), yang diterima tetap', async () => {
    sekarang = new Date('2027-01-03T17:00:00.000Z'); // 4 Jan 00.00 WIB
    const r = await api(srv.url, `/api/v1/kelas/${id}/mulai`, { method: 'POST', cookie: pengurus, body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.data.status_kelas, 'BERJALAN');
    assert.equal(r.json.data.ditolak_otomatis, 1);
    const [p1] = await q('SELECT status_pendaftaran FROM pendaftaran WHERE pendaftaran_id = ?', [disetujui]);
    assert.equal(p1.status_pendaftaran, 'DISETUJUI');
    const [p2] = await q('SELECT status_pendaftaran, alasan_penolakan, diputuskan_oleh, diputuskan_pada FROM pendaftaran WHERE pendaftaran_id = ?', [menunggu]);
    assert.equal(p2.status_pendaftaran, 'DITOLAK');
    assert.equal(p2.alasan_penolakan, ALASAN_KELAS_MULAI);
    assert.equal(p2.diputuskan_oleh, null);
    assert.ok(p2.diputuskan_pada);
    const [aSistem] = await q("SELECT aktor, pengguna_id, aksi, nilai_sebelum, nilai_sesudah, alasan FROM audit_log WHERE entitas = 'PENDAFTARAN' AND entitas_id = ? AND aksi = 'TOLAK_OTOMATIS'", [menunggu]);
    assert.deepEqual({ ...aSistem }, { aktor: 'SISTEM', pengguna_id: null, aksi: 'TOLAK_OTOMATIS', nilai_sebelum: 'DIAJUKAN', nilai_sesudah: 'DITOLAK', alasan: ALASAN_KELAS_MULAI });
    const a = (await audit(id)).at(-1);
    assert.deepEqual([a.aksi, a.nilai_sebelum, a.nilai_sesudah], ['MULAI_KELAS', 'DIBUKA', 'BERJALAN']);
    // Kelas BERJALAN tidak lagi tampil ke publik dan tidak menerima pendaftar; Instruktur barunya bisa presensi.
    assert.ok(!(await api(srv.url, '/api/v1/kelas')).json.data.some((k) => k.id === id));
    const telat = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: isian({ kelas_id: id }) });
    assert.equal(telat.status >= 400, true);
    const ins2 = await masuk('instruktur2');
    assert.ok((await api(srv.url, `/instruktur/presensi?kelas=${id}`, { cookie: ins2 })).teks.includes('Anyaman Bambu'));
  });

  await t.test('BERJALAN: data dan jadwal terkunci (409 ERR_CLASS_LOCKED), halaman hanya baca', async () => {
    const r = await api(srv.url, `/api/v1/kelas/${id}`, { method: 'PUT', cookie: pengurus,
      body: kelasBaru(db.staf.instruktur2, { kuota_maks: 20, sesi: sesi(10), nama_kelas: 'Anyaman Bambu Lanjut' }) });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'ERR_CLASS_LOCKED');
    const hal = await api(srv.url, `/pengurus/kelas/${id}`, { cookie: pengurus });
    assert.match(hal.teks, /Data kelas terkunci/);
    assert.match(hal.teks, /<fieldset disabled/);
    assert.doesNotMatch(hal.teks, /data-simpan/);
    assert.match(hal.teks, /data-operasi="selesaikan"/);
    assert.match(hal.teks, /setelah sesi ke-10 berakhir/);
  });

  await t.test('selesaikan(): sebelum sesi ke-10 berakhir → 409; sesudahnya → SELESAI; tidak bisa dimulai lagi', async () => {
    sekarang = new Date('2027-02-04T03:59:00.000Z'); // sesi 10 berakhir 4 Feb 11.00 WIB = 04.00 UTC
    const awal = await api(srv.url, `/api/v1/kelas/${id}/selesaikan`, { method: 'POST', cookie: pengurus, body: {} });
    assert.equal(awal.status, 409);
    assert.equal(awal.json.error.code, 'ERR_TOO_EARLY');
    sekarang = new Date('2027-02-04T04:00:00.000Z');

    // Presensi belum lengkap → 422 ERR_ATTENDANCE_INCOMPLETE dan tombol nonaktif dengan alasan. Tanpa syarat ini kelas
    // bisa SELESAI, presensi ditolak 409 ERR_CLASS_NOT_RUNNING, dan hasilnya macet di BELUM_DAPAT_DIEVALUASI.
    const ins2 = await masuk('instruktur2');
    const sesiId = new Map((await q('SELECT nomor_sesi, sesi_id FROM sesi_pelatihan WHERE kelas_id = ?', [id])).map((x) => [x.nomor_sesi, x.sesi_id]));
    const catat = async (nomor) => {
      const x = await api(srv.url, '/api/v1/presensi/batch-sync', { method: 'POST', cookie: ins2, body: {
        kelas_id: id, sesi_id: sesiId.get(nomor),
        presensi_items: [{ pendaftaran_id: disetujui, status_hadir: nomor === 2 ? 'IZIN' : 'HADIR', sync_key: `uji-selesai-${nomor}`, dicatat_pada: sekarang.toISOString() }] } });
      assert.equal(x.status, 200, JSON.stringify(x.json));
      assert.equal(x.json.data.berhasil_disimpan, 1);
    };
    const kurang = await api(srv.url, `/api/v1/kelas/${id}/selesaikan`, { method: 'POST', cookie: pengurus, body: {} });
    assert.equal(kurang.status, 422);
    assert.equal(kurang.json.error.code, 'ERR_ATTENDANCE_INCOMPLETE');
    assert.match(kurang.json.error.message, /10 catatan peserta belum diisi di sesi 1, 2, .*dan 10/);
    for (let n = 1; n <= 9; n += 1) await catat(n);
    const sisa = await api(srv.url, `/api/v1/kelas/${id}/selesaikan`, { method: 'POST', cookie: pengurus, body: {} });
    assert.equal(sisa.status, 422);
    assert.match(sisa.json.error.message, /1 catatan peserta belum diisi di sesi 10\./);
    assert.equal(await statusKelas(id), 'BERJALAN');
    const halKurang = await api(srv.url, `/pengurus/kelas/${id}`, { cookie: pengurus });
    assert.match(halKurang.teks, /Presensi belum lengkap: 1 catatan peserta belum diisi di sesi 10/);
    assert.match(halKurang.teks, /<button[^>]*disabled[^>]*data-operasi="selesaikan"|<button[^>]*data-operasi="selesaikan"[^>]*disabled/);
    await catat(10);

    const r = await api(srv.url, `/api/v1/kelas/${id}/selesaikan`, { method: 'POST', cookie: pengurus, body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.data.status_kelas, 'SELESAI');
    const a = (await audit(id)).at(-1);
    assert.deepEqual([a.aksi, a.nilai_sebelum, a.nilai_sesudah], ['SELESAIKAN_KELAS', 'BERJALAN', 'SELESAI']);
    for (const op of ['buka', 'mulai', 'selesaikan']) {
      const x = await api(srv.url, `/api/v1/kelas/${id}/${op}`, { method: 'POST', cookie: pengurus, body: {} });
      assert.equal(x.status, 409, op);
      assert.equal(x.json.error.code, 'ERR_INVALID_TRANSITION', op);
    }
    const hal = await api(srv.url, `/pengurus/kelas/${id}`, { cookie: pengurus });
    assert.match(hal.teks, /Kelas sudah selesai/);
    assert.doesNotMatch(hal.teks, /data-operasi=/);
    // Kelas SELESAI tetap muncul di rekap kelulusan (evaluasi kelas BERJALAN dan SELESAI).
    assert.ok((await api(srv.url, '/pengurus/kelulusan', { cookie: pengurus })).teks.includes('Anyaman Bambu'));
  });

  await t.test('REQ-D05: jejak audit menampilkan perubahan kelas dengan kalimat, tanpa kode mentah', async () => {
    const { teks } = await api(srv.url, '/pengurus/audit?jenis=kelas', { cookie: pengurus });
    for (const s of ['Membuat kelas', 'Mengatur jadwal sesi', 'Mengubah data kelas', 'Menghapus sesi', 'Membuka pendaftaran kelas',
      'Memulai kelas', 'Menyelesaikan kelas']) assert.ok(teks.includes(s), s);
    assert.match(teks, /Kuota: 25<\/span>.*?<strong class="font-medium">Kuota: 20<\/strong>/s);
    assert.ok(!/\b(BUAT_KELAS|UBAH_KELAS|ATUR_SESI|BUKA_KELAS|MULAI_KELAS|SELESAIKAN_KELAS)\b/.test(teks.replace(/<[^>]*>/g, ' ')));
    const daftar = await api(srv.url, '/pengurus/audit?jenis=pendaftaran', { cookie: pengurus });
    assert.ok(daftar.teks.includes(`Alasan: ${ALASAN_KELAS_MULAI}`));
    assert.ok(daftar.teks.includes('Menolak otomatis'));
  });

  await t.test('daftar kelas: filter status', async () => {
    const selesai = await api(srv.url, '/pengurus/kelas?status=SELESAI', { cookie: pengurus });
    assert.ok(selesai.teks.includes('Anyaman Bambu'));
    assert.ok(!selesai.teks.includes('Menjahit Dasar'));
    const ngawur = await api(srv.url, '/pengurus/kelas?status=HAPUS', { cookie: pengurus });
    assert.equal(ngawur.status, 200);
    assert.ok(ngawur.teks.includes('Menjahit Dasar'));
  });
});
