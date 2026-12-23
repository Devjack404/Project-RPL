// Uji integrasi nilai praktik dan kelulusan (REQ-F04, REQ-D02, REQ-D05) dengan MariaDB sungguhan.
// TC-002: 8 HADIR dan nilai 74,90 → TIDAK_LULUS; pengesahan oleh Pengurus inti tercatat di audit.
// Pengesahan per pendaftaran sesuai G2: POST /api/v1/evaluasi/{pendaftaran_id}/pengesahan; data belum lengkap → 422.
const test = require('node:test');
const assert = require('node:assert/strict');
const { adaDb, cfgUji, siapkanDb, jalankan, api, isian, SANDI_UJI } = require('./bantu');

// Menjahit Dasar (kelas 1): sesi 10 = 4 Feb 2027 08.00 WIB (01.00 UTC).
const SEBELUM_SESI_10 = new Date('2027-02-03T05:00:00.000Z');
const SESUDAH_SESI_10 = new Date('2027-02-05T05:00:00.000Z');

// [pola presensi 10 sesi (H/I/A, '-' = belum terkirim), nilai yang akan diisi]
const PESERTA = [
  ['HHHHIHHHIH', '74,90'], // A: TC-002, 8 HADIR + 2 IZIN → TIDAK_LULUS
  ['HHAHHHHAHH', '75'], // B: 8 HADIR, 75,00 → LULUS (batas bawah)
  ['HIHHIHHIHH', '90'], // C: 7 HADIR + 3 IZIN, 90 → TIDAK_LULUS (IZIN bukan hadir)
  ['HHHHHHHHHH', '74.99'], // D: 74,99 → TIDAK_LULUS (tanpa pembulatan)
  ['HHHHHHHHH-', '85'], // E: presensi sesi 10 belum terkirim → BELUM_DAPAT_DIEVALUASI
  ['HHHHHHHHHH', null], // F: nilai belum diisi → BELUM_DAPAT_DIEVALUASI
  ['HHHHHHHHHH', '80'], ['HHHHHHHHHH', '80'], ['HHHHHHHHHH', '80'], ['HHHHHHHHHH', '80'],
];
const KODE = { H: 'HADIR', I: 'IZIN', A: 'ALFA' };
const KODE_MENTAH = /\b(LULUS|TIDAK_LULUS|BELUM_DAPAT_DIEVALUASI|BERJALAN|DISETUJUI)\b/;

test('nilai praktik dan kelulusan (integrasi MariaDB)', { skip: !adaDb && 'DB_PASSWORD/DB_MIGRASI_PASSWORD belum diisi di .env' }, async (t) => {
  const db = await siapkanDb();
  const cfg = cfgUji();
  let sekarang = SEBELUM_SESI_10;
  const srv = await jalankan(db.poolApp, cfg, () => sekarang);
  t.after(async () => { await srv.tutup(); await db.tutup(); });

  const masuk = async (username) => (await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username, sandi: SANDI_UJI } })).cookie;
  const q = (sql, p = []) => db.poolMigrasi.query(sql, p);
  const isiNilai = (id, nilai, cookie) => api(srv.url, `/api/v1/evaluasi/${id}/nilai`, { method: 'PUT', body: { nilai_praktik: nilai }, cookie });
  const sahkan = (id, cookie) => api(srv.url, `/api/v1/evaluasi/${id}/pengesahan`, { method: 'POST', body: {}, cookie });
  const auditEvaluasi = () => q("SELECT * FROM audit_log WHERE entitas = 'EVALUASI_PRAKTIK' ORDER BY audit_id");

  const selektor = await masuk('selektor');
  const instruktur = await masuk('instruktur'); // mengampu kelas 1
  const instruktur2 = await masuk('instruktur2');
  const pengurus = await masuk('pengurus');

  // 10 peserta diterima di kelas 1 (+1 masih menunggu seleksi), lalu kelas berjalan dan presensi terisi.
  const ids = [];
  for (let i = 0; i < PESERTA.length + 1; i += 1) {
    const r = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: isian({ kelas_id: 1, nama: `Peserta ${String.fromCharCode(65 + i)}` }) });
    assert.equal(r.status, 201);
    ids.push(r.json.data.pendaftaran_id);
  }
  const menunggu = ids.pop();
  for (const id of ids) {
    assert.equal((await api(srv.url, `/api/v1/seleksi/${id}`, { method: 'PATCH', body: { keputusan: 'SETUJUI' }, cookie: selektor })).status, 200);
  }
  await q("UPDATE kelas_pelatihan SET status_kelas = 'BERJALAN' WHERE kelas_id = 1");
  const sesi = (await q('SELECT sesi_id FROM sesi_pelatihan WHERE kelas_id = 1 ORDER BY nomor_sesi')).map((s) => s.sesi_id);
  for (let i = 0; i < PESERTA.length; i += 1) {
    for (let s = 0; s < 10; s += 1) {
      const kode = KODE[PESERTA[i][0][s]];
      if (!kode) continue;
      await q(`INSERT INTO presensi (pendaftaran_id, sesi_id, status_hadir, dicatat_oleh, dicatat_pada, sync_key)
               VALUES (?, ?, ?, ?, '2027-01-05 03:00:00', ?)`, [ids[i], sesi[s], kode, db.staf.instruktur, `UJI-${ids[i]}-${s}`]);
    }
  }
  const [A, B, C, D, E, F] = ids;

  await t.test('akses peran: Selektor tidak bisa membuka halaman nilai/kelulusan; hanya Instruktur kelas itu mengisi nilai', async () => {
    assert.equal((await api(srv.url, '/instruktur/nilai', { cookie: selektor })).status, 403);
    assert.equal((await api(srv.url, '/pengurus/kelulusan', { cookie: selektor })).status, 403);
    assert.equal((await api(srv.url, '/instruktur/nilai', { cookie: pengurus })).status, 403);
    const tamu = await fetch(srv.url + '/instruktur/nilai', { redirect: 'manual' });
    assert.equal(tamu.status, 302);
    assert.match(tamu.headers.get('location'), /^\/staf\/masuk\?ke=/);

    for (const cookie of [selektor, pengurus]) {
      const r = await isiNilai(A, '80', cookie);
      assert.equal(r.status, 403);
      assert.equal(r.json.error.code, 'ERR_FORBIDDEN_ROLE');
    }
    const lain = await isiNilai(A, '80', instruktur2);
    assert.equal(lain.status, 403);
    assert.equal(lain.json.error.code, 'ERR_NOT_CLASS_INSTRUCTOR');
    assert.equal((await isiNilai(A, '80')).status, 401);
    assert.equal((await q('SELECT COUNT(*) n FROM evaluasi_praktik'))[0].n, 0);
  });

  await t.test('akses peran: Instruktur dan Selektor tidak bisa mengesahkan; Instruktur hanya melihat rekap', async () => {
    for (const cookie of [instruktur, selektor]) {
      const r = await sahkan(ids[0], cookie);
      assert.equal(r.status, 403);
      assert.equal(r.json.error.code, 'ERR_FORBIDDEN_ROLE');
    }
    const h = await api(srv.url, '/pengurus/kelulusan', { cookie: instruktur });
    assert.equal(h.status, 200);
    assert.match(h.teks, /Menjahit Dasar/);
    assert.doesNotMatch(h.teks, /data-sahkan/, 'tanpa tombol Sahkan untuk Instruktur');
    // Instruktur lain tidak melihat kelas yang tidak diampu.
    assert.doesNotMatch((await api(srv.url, '/pengurus/kelulusan', { cookie: instruktur2 })).teks, /Menjahit Dasar/);
  });

  await t.test('REQ-F04 prasyarat: nilai ditolak sebelum sesi ke-10 berlangsung', async () => {
    const r = await isiNilai(A, '80', instruktur);
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'ERR_FINAL_SESSION_NOT_STARTED');
    const h = await api(srv.url, '/instruktur/nilai', { cookie: instruktur });
    assert.match(h.teks, /Belum waktunya menilai/);
    assert.match(h.teks, /id="nilai-\d+"[^>]*disabled/);
    sekarang = SESUDAH_SESI_10;
  });

  await t.test('REQ-F04 (1): nilai di luar 0–100 atau lebih dari dua desimal ditolak; peserta belum diterima ditolak', async () => {
    for (const nilai of ['100.01', '-1', '74.999', 'tujuh puluh', '', null, 101]) {
      const r = await isiNilai(A, nilai, instruktur);
      assert.equal(r.status, 400, JSON.stringify(nilai));
      assert.equal(r.json.error.code, 'ERR_VALIDATION');
      assert.equal(r.json.error.field, 'nilai_praktik');
    }
    const r = await isiNilai(menunggu, '80', instruktur);
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'ERR_NOT_ACCEPTED_PARTICIPANT');
    assert.equal((await q('SELECT COUNT(*) n FROM evaluasi_praktik'))[0].n, 0);
    assert.equal((await auditEvaluasi()).length, 0);
  });

  await t.test('REQ-F04 (3) + REQ-D02: nilai tersimpan, status dihitung ulang, setiap perubahan diaudit', async () => {
    const a = await isiNilai(A, '74,90', instruktur);
    assert.equal(a.status, 200, JSON.stringify(a.json));
    assert.equal(a.json.data.nilai_praktik, '74.90');
    assert.equal(a.json.data.status_kelulusan, 'TIDAK_LULUS');
    assert.equal(a.json.data.tampil.label, 'Tidak lulus');

    assert.equal((await isiNilai(A, 80, instruktur)).json.data.status_kelulusan, 'LULUS');
    assert.equal((await isiNilai(A, '74.9', instruktur)).json.data.status_kelulusan, 'TIDAK_LULUS');
    const sama = await isiNilai(A, '74.90', instruktur);
    assert.equal(sama.json.data.berubah, false, 'nilai sama tidak dihitung perubahan');

    const log = await auditEvaluasi();
    assert.deepEqual(log.map((x) => [x.aksi, x.nilai_sebelum, x.nilai_sesudah]), [
      ['ISI_NILAI', null, '74.90'], ['UBAH_NILAI', '74.90', '80.00'], ['UBAH_NILAI', '80.00', '74.90'],
    ]);
    assert.ok(log.every((x) => x.aktor === 'STAF' && x.pengguna_id === db.staf.instruktur));

    const harap = { [B]: 'LULUS', [C]: 'TIDAK_LULUS', [D]: 'TIDAK_LULUS', [E]: 'BELUM_DAPAT_DIEVALUASI' };
    for (let i = 1; i < PESERTA.length; i += 1) {
      if (PESERTA[i][1] === null) continue;
      const r = await isiNilai(ids[i], PESERTA[i][1], instruktur);
      assert.equal(r.status, 200);
      if (harap[ids[i]]) assert.equal(r.json.data.status_kelulusan, harap[ids[i]], `peserta ${i}`);
    }
    const [e] = await q('SELECT nilai_praktik, instruktur_id, dinilai_pada, disahkan_oleh FROM evaluasi_praktik WHERE pendaftaran_id = ?', [B]);
    assert.equal(e.nilai_praktik, '75.00');
    assert.equal(e.instruktur_id, db.staf.instruktur);
    assert.equal(String(e.dinilai_pada).slice(0, 19), '2027-02-05 05:00:00');
    assert.equal(e.disahkan_oleh, null);
  });

  await t.test('REQ-D02 (3): data belum lengkap → Sahkan peserta itu tidak aktif dan ditolak 422; label tanpa kode mentah', async () => {
    const h = await api(srv.url, '/pengurus/kelulusan', { cookie: pengurus });
    assert.equal(h.status, 200);
    for (const id of [E, F]) assert.match(h.teks, new RegExp(`<button[^>]*\\sdisabled\\s[^>]*data-sahkan="${id}"`), `Sahkan ${id} nonaktif`);
    assert.doesNotMatch(h.teks, new RegExp(`<button[^>]*\\sdisabled\\s[^>]*data-sahkan="${A}"`), 'Sahkan A aktif');
    assert.match(h.teks, /Presensi baru 9 dari 10 sesi/);
    assert.match(h.teks, /Nilai belum diisi/);
    assert.match(h.teks, /Tidak lulus/);
    assert.match(h.teks, /Menunggu pengesahan/);
    assert.doesNotMatch(h.teks, KODE_MENTAH);
    assert.doesNotMatch((await api(srv.url, '/instruktur/nilai', { cookie: instruktur })).teks, KODE_MENTAH);

    for (const id of [E, F]) {
      const r = await sahkan(id, pengurus);
      assert.equal(r.status, 422);
      assert.equal(r.json.error.code, 'ERR_EVALUATION_INCOMPLETE');
      assert.match(r.json.error.message, /Presensi 10 sesi atau nilai belum lengkap/);
    }
    const bukan = await sahkan(menunggu, pengurus);
    assert.equal(bukan.status, 409);
    assert.equal(bukan.json.error.code, 'ERR_NOT_ACCEPTED_PARTICIPANT');
    assert.equal((await q('SELECT COUNT(*) n FROM evaluasi_praktik WHERE disahkan_oleh IS NOT NULL'))[0].n, 0);
  });

  await t.test('pengesahan menghitung ulang dari data terbaru; hanya peserta yang disahkan yang terkunci', async () => {
    assert.equal((await isiNilai(F, '80', instruktur)).status, 200);
    // Presensi sesi 10 peserta E baru terkirim dari HP Instruktur.
    const kirim = await api(srv.url, '/api/v1/presensi/batch-sync', { method: 'POST', cookie: instruktur, body: {
      kelas_id: 1, sesi_id: sesi[9], presensi_items: [{ pendaftaran_id: E, status_hadir: 'HADIR', sync_key: `UJI-${E}-9-hp`, dicatat_pada: '2027-02-04T02:00:00.000Z' }],
    } });
    assert.equal(kirim.json.data.berhasil_disimpan, 1);
    const r = await sahkan(E, pengurus);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.data.pendaftaran_id, E);
    assert.equal(r.json.data.status_kelulusan, 'LULUS', 'presensi sesi 10 menyusul');
    assert.equal(r.json.data.boleh_diberi_surat, true);

    const kunci = await isiNilai(E, '90', instruktur);
    assert.equal(kunci.status, 409);
    assert.equal(kunci.json.error.code, 'ERR_RESULT_APPROVED');
    assert.equal((await isiNilai(B, '75', instruktur)).status, 200, 'peserta lain masih bisa dinilai');
    const n = await api(srv.url, '/instruktur/nilai', { cookie: instruktur });
    assert.match(n.teks, /1 peserta sudah disahkan hasilnya/);
    const h = await api(srv.url, '/pengurus/kelulusan', { cookie: pengurus });
    assert.match(h.teks, /1 dari 10 peserta sudah disahkan/);
    assert.match(h.teks, /Disahkan Rahmat Hidayat/);
    // Pengesahan tidak menerbitkan surat; surat diterbitkan lewat tombol tersendiri (POST /api/v1/surat).
    assert.match(h.teks, new RegExp(`data-terbitkan="${E}"`));
    assert.equal((await q('SELECT COUNT(*) n FROM surat_hasil'))[0].n, 0);
  });

  await t.test('TC-002: 8 HADIR + 74,90 → TIDAK_LULUS; pengesahan Pengurus inti tercatat', async () => {
    const h = await api(srv.url, '/pengurus/kelulusan', { cookie: pengurus });
    assert.doesNotMatch(h.teks, /<button[^>]*\sdisabled\s[^>]*data-sahkan/, 'Sahkan aktif saat data lengkap');
    const a0 = await sahkan(A, pengurus);
    assert.equal(a0.status, 200, JSON.stringify(a0.json));
    assert.equal(a0.json.data.status_kelulusan, 'TIDAK_LULUS');
    assert.equal(a0.json.data.tampil.label, 'Tidak lulus');
    assert.equal(a0.json.data.boleh_diberi_surat, false);
    for (const id of ids) if (id !== A && id !== E) assert.equal((await sahkan(id, pengurus)).status, 200, `sahkan ${id}`);

    const [a] = await q('SELECT evaluasi_id, status_kelulusan, disahkan_oleh, disahkan_pada FROM evaluasi_praktik WHERE pendaftaran_id = ?', [A]);
    assert.equal(a.status_kelulusan, 'TIDAK_LULUS');
    assert.equal(a.disahkan_oleh, db.staf.pengurus);
    assert.equal(String(a.disahkan_pada).slice(0, 19), '2027-02-05 05:00:00');
    const st = Object.fromEntries((await q('SELECT pendaftaran_id, status_kelulusan FROM evaluasi_praktik')).map((x) => [x.pendaftaran_id, x.status_kelulusan]));
    assert.equal(st[B], 'LULUS', '8 HADIR + 75,00');
    assert.equal(st[C], 'TIDAK_LULUS', '7 HADIR + 3 IZIN + 90');
    assert.equal(st[D], 'TIDAK_LULUS', '74,99');
    assert.equal(st[E], 'LULUS', 'presensi sesi 10 menyusul');

    const sah = await q("SELECT * FROM audit_log WHERE aksi = 'SAHKAN' ORDER BY audit_id");
    assert.equal(sah.length, 10);
    assert.ok(sah.every((x) => x.aktor === 'STAF' && x.pengguna_id === db.staf.pengurus && x.entitas === 'EVALUASI_PRAKTIK'));
    const sahA = sah.find((x) => x.entitas_id === a.evaluasi_id);
    assert.equal(sahA.nilai_sebelum, 'BELUM_SAH');
    assert.equal(sahA.nilai_sesudah, 'TIDAK_LULUS');
    assert.equal(sahA.alasan, 'Dasar: HADIR 8 dari 10 sesi, nilai 74.90');
  });

  await t.test('REQ-F04 (2): setelah disahkan nilai terkunci dan pengesahan tidak bisa diulang', async () => {
    const r = await isiNilai(A, '90', instruktur);
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'ERR_RESULT_APPROVED');
    assert.equal((await q('SELECT nilai_praktik FROM evaluasi_praktik WHERE pendaftaran_id = ?', [A]))[0].nilai_praktik, '74.90');

    const h = await api(srv.url, '/pengurus/kelulusan', { cookie: pengurus });
    assert.match(h.teks, /Hasil sudah disahkan/);
    assert.match(h.teks, /Rahmat Hidayat/);
    assert.doesNotMatch(h.teks, /data-sahkan/);
    assert.equal((h.teks.match(/data-terbitkan="/g) || []).length, 7, 'Terbitkan surat hanya untuk 7 peserta LULUS');
    const ulang = await sahkan(A, pengurus);
    assert.equal(ulang.status, 409);
    assert.equal(ulang.json.error.code, 'ERR_ALREADY_APPROVED');

    const n = await api(srv.url, '/instruktur/nilai', { cookie: instruktur });
    assert.match(n.teks, /Nilai terkunci/);
    assert.match(n.teks, /id="nilai-\d+"[^>]*disabled/);
  });

  await t.test('REQ-D05: audit nilai dan pengesahan lengkap, tanpa NIK utuh', async () => {
    const log = await auditEvaluasi();
    const aksi = log.reduce((m, x) => ({ ...m, [x.aksi]: (m[x.aksi] || 0) + 1 }), {});
    assert.deepEqual(aksi, { ISI_NILAI: 10, UBAH_NILAI: 2, SAHKAN: 10 });
    for (const x of log) {
      for (const kolom of [x.nilai_sebelum, x.nilai_sesudah, x.alasan]) assert.doesNotMatch(String(kolom ?? ''), /\d{16}/);
    }
  });
});
