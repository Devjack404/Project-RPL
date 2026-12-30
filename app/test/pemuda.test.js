// Uji integrasi Slice 5 dengan MariaDB sungguhan:
// - presensi terkunci per peserta setelah hasilnya disahkan (README);
// - akses Pemuda REQ-F06: kode peserta + PIN, kunci 5× salah / 15 menit, hanya data sendiri (403), tanpa NIK;
// - REQ-D06 Surat Keterangan Hasil Pelatihan (PDF): pengesahan per peserta (POST /api/v1/evaluasi/{id}/pengesahan),
//   lalu Pengurus inti menerbitkan surat lewat tombol (POST /api/v1/surat), PDF di GET /api/v1/surat/{id}/pdf (G2 6.3, 6.7).
//   G1 belum punya kasus uji D06; usulan TC-006 ada di README.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { adaDb, cfgUji, siapkanDb, jalankan, api, isian, teksPdf, SANDI_UJI } = require('./bantu');

// Menjahit Dasar (kelas 1): sesi 10 = 4 Feb 2027 08.00 WIB.
const SESUDAH_SESI_10 = new Date('2027-02-05T05:00:00.000Z');
const KODE = { H: 'HADIR', I: 'IZIN', A: 'ALFA' };
// Durasi JP per sesi dibuat tidak seragam agar total JP benar-benar dijumlah (bukan 10 × 4).
const JP = [3, 4, 4, 4, 4, 4, 4, 4, 4, 5]; // total 40

test('akses Pemuda, kunci presensi, dan surat hasil (integrasi MariaDB)', { skip: !adaDb && 'DB_PASSWORD/DB_MIGRASI_PASSWORD belum diisi di .env' }, async (t) => {
  const db = await siapkanDb();
  const cfg = cfgUji();
  const sekarang = SESUDAH_SESI_10;
  const srv = await jalankan(db.poolApp, cfg, () => sekarang);
  t.after(async () => { await srv.tutup(); await db.tutup(); fs.rmSync(cfg.suratDir, { recursive: true, force: true }); });

  const q = (sql, p = []) => db.poolMigrasi.query(sql, p);
  const masukStaf = async (username) => (await api(srv.url, '/api/v1/auth/masuk-staf', { method: 'POST', body: { username, sandi: SANDI_UJI } })).cookie;
  const masukPemuda = (kode_peserta, pin) => api(srv.url, '/api/v1/auth/masuk-peserta', { method: 'POST', body: { kode_peserta, pin } });
  const selektor = await masukStaf('selektor');
  const instruktur = await masukStaf('instruktur');
  const pengurus = await masukStaf('pengurus');

  // Peserta: [nama, PIN, pola presensi, nilai, keputusan seleksi]
  const DATA = {
    lulus: ['Lestari Ayu', '583920', 'HHHHHHHHHI', '88.50', 'SETUJUI'],
    tidakLulus: ['Agus Salim', '640217', 'HHHHIHHHIH', '74.90', 'SETUJUI'], // TC-002
    lulus2: ['Bagus Pratama', '719364', 'HHHHHHHHHH', '80.00', 'SETUJUI'],
    menunggu: ['Wati Suryani', '825146', null, null, null],
    ditolak: ['Rina Kartika', '371958', null, null, 'TOLAK'],
  };
  const P = {};
  for (const [kunci, [nama, pin, , , keputusan]] of Object.entries(DATA)) {
    const r = await api(srv.url, '/api/v1/pendaftaran', { method: 'POST', body: isian({ kelas_id: 1, nama, pin, tanggal_lahir: '2003-04-12' }) });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    P[kunci] = { id: r.json.data.pendaftaran_id, kode: r.json.data.kode_peserta, pin, nama };
    if (keputusan) {
      const body = keputusan === 'TOLAK' ? { keputusan, alasan_penolakan: 'Jadwal bentrok dengan pekerjaan pendaftar' } : { keputusan };
      assert.equal((await api(srv.url, `/api/v1/seleksi/${P[kunci].id}`, { method: 'PATCH', body, cookie: selektor })).status, 200);
    }
  }
  const nik = await q('SELECT nik_samaran, tanggal_lahir FROM peserta');

  // Kelas berjalan, 10 sesi dengan JP berbeda, presensi dan nilai terisi (langsung di basis data).
  await q("UPDATE kelas_pelatihan SET status_kelas = 'BERJALAN' WHERE kelas_id = 1");
  const sesi = (await q('SELECT sesi_id FROM sesi_pelatihan WHERE kelas_id = 1 ORDER BY nomor_sesi')).map((s) => s.sesi_id);
  for (let i = 0; i < 10; i += 1) await q('UPDATE sesi_pelatihan SET durasi_jp = ? WHERE sesi_id = ?', [JP[i], sesi[i]]);
  for (const [kunci, [, , pola, nilai]] of Object.entries(DATA)) {
    if (!pola) continue;
    for (let s = 0; s < 10; s += 1) {
      await q(`INSERT INTO presensi (pendaftaran_id, sesi_id, status_hadir, dicatat_oleh, dicatat_pada, sync_key)
               VALUES (?, ?, ?, ?, '2027-01-05 03:00:00', ?)`, [P[kunci].id, sesi[s], KODE[pola[s]], db.staf.instruktur, `UJI-P${P[kunci].id}-S${s}`]);
    }
    await q(`INSERT INTO evaluasi_praktik (pendaftaran_id, instruktur_id, nilai_praktik, dinilai_pada, status_kelulusan)
             VALUES (?, ?, ?, '2027-02-04 05:00:00', 'BELUM_DAPAT_DIEVALUASI')`, [P[kunci].id, db.staf.instruktur, nilai]);
  }

  const cookie = {};

  await t.test('REQ-F06: login Pemuda dengan kode peserta + PIN; isian salah ditolak', async () => {
    for (const [kode, pin, field] of [['DM-12', '583920', 'kode_peserta'], ['', '583920', 'kode_peserta'], [P.lulus.kode, '5839', 'pin'], [P.lulus.kode, 'abcdef', 'pin']]) {
      const r = await masukPemuda(kode, pin);
      assert.equal(r.status, 400);
      assert.equal(r.json.error.field, field);
    }
    const salah = await masukPemuda(P.lulus.kode, '583921');
    assert.equal(salah.status, 401);
    assert.equal(salah.json.error.code, 'ERR_INVALID_CREDENTIALS');
    const tidakAda = await masukPemuda('DM-ZZZZZZ', '583920');
    assert.equal(tidakAda.status, 401);
    assert.equal(tidakAda.json.error.message, salah.json.error.message, 'kode tidak ada = jawaban sama');

    for (const k of Object.keys(P)) {
      // Kode boleh diketik huruf kecil / tanpa "DM-".
      const ketik = k === 'lulus' ? P[k].kode.toLowerCase() : (k === 'lulus2' ? P[k].kode.slice(3) : P[k].kode);
      const r = await masukPemuda(ketik, P[k].pin);
      assert.equal(r.status, 200, `${k}: ${JSON.stringify(r.json)}`);
      assert.deepEqual(r.json.data, { nama: P[k].nama, kode_peserta: P[k].kode });
      cookie[k] = r.cookie;
    }
  });

  await t.test('REQ-F06 (3): 5 PIN salah dalam 15 menit → login dikunci sementara, PIN benar pun ditolak', async () => {
    for (let i = 0; i < 5; i += 1) assert.equal((await masukPemuda(P.ditolak.kode, '000111')).status, 401);
    const kunci = await masukPemuda(P.ditolak.kode, P.ditolak.pin);
    assert.equal(kunci.status, 429);
    assert.equal(kunci.json.error.code, 'ERR_LOGIN_LOCKED');
    assert.match(kunci.json.error.message, /15 menit/);
    // Kode lain tidak ikut terkunci.
    assert.equal((await masukPemuda(P.menunggu.kode, P.menunggu.pin)).status, 200);
  });

  await t.test('REQ-F06 (1): hanya data milik sendiri; data peserta lain dijawab 403', async () => {
    const sendiri = await api(srv.url, `/api/v1/pemuda/pendaftaran/${P.lulus.id}`, { cookie: cookie.lulus });
    assert.equal(sendiri.status, 200);
    assert.equal(sendiri.json.data.pendaftaran_id, P.lulus.id);
    for (const id of [P.tidakLulus.id, P.lulus2.id, 999999, 'abc']) {
      const r = await api(srv.url, `/api/v1/pemuda/pendaftaran/${id}`, { cookie: cookie.lulus });
      assert.equal(r.status, 403, `pendaftaran ${id}`);
      assert.equal(r.json.error.code, 'ERR_FORBIDDEN_OWNER');
    }
    const saya = await api(srv.url, '/api/v1/pemuda/saya', { cookie: cookie.lulus });
    assert.deepEqual(saya.json.data.pendaftaran.map((d) => d.pendaftaran_id), [P.lulus.id]);
    // Tanpa login, dan staf (bukan Pemuda), tidak bisa membuka data Pemuda.
    assert.equal((await api(srv.url, '/api/v1/pemuda/saya')).status, 401);
    assert.equal((await api(srv.url, '/api/v1/pemuda/saya', { cookie: selektor })).status, 401);
    const tamu = await fetch(srv.url + '/pemuda/status', { redirect: 'manual' });
    assert.equal(tamu.status, 302);
    assert.equal(tamu.headers.get('location'), '/pemuda/masuk');
    // Pemuda tidak bisa membuka halaman staf.
    assert.equal((await api(srv.url, '/selektor/antrean', { cookie: cookie.lulus })).status, 302);
  });

  await t.test('REQ-F06: status pendaftaran, alasan penolakan, riwayat presensi; tanpa NIK dan tanggal lahir', async () => {
    const tunggu = await api(srv.url, '/pemuda/status', { cookie: cookie.menunggu });
    assert.equal(tunggu.status, 200);
    assert.match(tunggu.teks, /Halo, Wati/);
    assert.match(tunggu.teks, /Menunggu seleksi/);

    const tolak = await api(srv.url, '/pemuda/status', { cookie: cookie.ditolak });
    assert.match(tolak.teks, /Ditolak/);
    assert.match(tolak.teks, /Jadwal bentrok dengan pekerjaan pendaftar/);
    assert.match(tolak.teks, /Diputuskan oleh Selektor/);

    const lulus = await api(srv.url, '/pemuda/status', { cookie: cookie.lulus });
    assert.match(lulus.teks, /Diterima/);
    assert.match(lulus.teks, /9<\/span><span[^>]*> \/ 10 sesi hadir/);
    assert.match(lulus.teks, /Menunggu pengesahan/, 'data lengkap tetapi belum disahkan');
    assert.match(lulus.teks, /88,50/);
    assert.doesNotMatch(lulus.teks, /Unduh PDF/, 'surat belum ada sebelum pengesahan');

    const json = await api(srv.url, '/api/v1/pemuda/saya', { cookie: cookie.lulus });
    assert.equal(json.json.data.pendaftaran[0].hasil, 'MENUNGGU_PENGESAHAN');
    assert.deepEqual(json.json.data.pendaftaran[0].presensi.map((p) => p.status_hadir[0]).join(''), 'HHHHHHHHHI');
    for (const teks of [tunggu.teks, tolak.teks, lulus.teks, json.teks]) {
      assert.doesNotMatch(teks, /\d{16}/, 'tidak ada NIK utuh');
      for (const n of nik) {
        assert.ok(!teks.includes(n.nik_samaran), 'NIK samaran pun tidak tampil');
        assert.ok(!teks.includes(n.tanggal_lahir), 'tanggal lahir tidak tampil');
      }
    }
  });

  await t.test('REQ-D06 (1): sebelum disahkan surat tidak bisa diunduh', async () => {
    const r = await api(srv.url, `/pemuda/surat/${P.lulus.id}`, { cookie: cookie.lulus });
    assert.equal(r.status, 409);
    assert.match(r.teks, /Surat hanya untuk peserta yang dinyatakan Lulus/);
    assert.equal((await q('SELECT COUNT(*) n FROM surat_hasil'))[0].n, 0);
  });

  await t.test('REQ-D06 (2): pengesahan tidak menerbitkan surat; status Pemuda menampilkan "Surat belum diterbitkan"', async () => {
    for (const k of ['lulus', 'tidakLulus', 'lulus2']) {
      const r = await api(srv.url, `/api/v1/evaluasi/${P[k].id}/pengesahan`, { method: 'POST', body: {}, cookie: pengurus });
      assert.equal(r.status, 200, JSON.stringify(r.json));
    }
    assert.equal((await q('SELECT COUNT(*) n FROM surat_hasil'))[0].n, 0);
    const st = await api(srv.url, '/pemuda/status', { cookie: cookie.lulus });
    assert.match(st.teks, /Surat belum diterbitkan/);
    assert.match(st.teks, /Belum ada/);
    assert.doesNotMatch(st.teks, /Unduh PDF/);
    const r = await api(srv.url, `/pemuda/surat/${P.lulus.id}`, { cookie: cookie.lulus });
    assert.equal(r.status, 409);
    assert.match(r.teks, /surat belum diterbitkan Pengurus inti/);
    // Halaman Surat Pengurus inti: dua peserta LULUS sah menunggu diterbitkan.
    const h = await api(srv.url, '/pengurus/surat', { cookie: pengurus });
    assert.equal(h.status, 200);
    assert.match(h.teks, /0 surat terbit · 2 menunggu diterbitkan/);
    for (const k of ['lulus', 'lulus2']) assert.ok(h.teks.includes(`data-terbitkan="${P[k].id}"`), k);
    assert.ok(!h.teks.includes(`data-terbitkan="${P.tidakLulus.id}"`));
    assert.doesNotMatch(h.teks, /\d{16}/);
    assert.equal((await api(srv.url, '/pengurus/surat', { cookie: selektor })).status, 403);
  });

  await t.test('REQ-D06 (2): "Terbitkan surat" (POST /api/v1/surat): nomor unik berurutan, total JP = jumlah 10 sesi, audit STAF', async () => {
    const terbit = (pendaftaran_id, c = pengurus) => api(srv.url, '/api/v1/surat', { method: 'POST', body: { pendaftaran_id }, cookie: c });
    for (const c of [selektor, instruktur]) {
      const r = await terbit(P.lulus.id, c);
      assert.equal(r.status, 403);
      assert.equal(r.json.error.code, 'ERR_FORBIDDEN_ROLE');
    }
    assert.equal((await terbit(P.lulus.id, cookie.lulus)).status, 401, 'Pemuda tidak bisa menerbitkan');
    assert.equal((await terbit('abc')).status, 400);
    assert.equal((await terbit(999999)).status, 404);
    for (const k of ['tidakLulus', 'menunggu']) {
      const r = await terbit(P[k].id);
      assert.equal(r.status, 409, k);
      assert.equal(r.json.error.code, 'ERR_LETTER_NOT_AVAILABLE');
    }

    const a = await terbit(P.lulus.id);
    assert.equal(a.status, 201, JSON.stringify(a.json));
    assert.equal(a.json.data.nomor_registrasi, 'SKHP/DM/2027/0001');
    assert.equal(a.json.data.total_jp, 40);
    const b = await terbit(P.lulus2.id);
    assert.equal(b.json.data.nomor_registrasi, 'SKHP/DM/2027/0002');
    const ulang = await terbit(P.lulus.id);
    assert.equal(ulang.status, 409);
    assert.equal(ulang.json.error.code, 'ERR_LETTER_ALREADY_ISSUED');

    const surat = await q('SELECT * FROM surat_hasil ORDER BY surat_id');
    assert.deepEqual(surat.map((x) => x.pendaftaran_id), [P.lulus.id, P.lulus2.id]);
    for (const x of surat) {
      assert.equal(x.total_jp, JP.reduce((m, n) => m + n, 0));
      assert.equal(x.tanggal_terbit, '2027-02-05');
      assert.equal(x.status_surat, 'TERBIT');
      assert.ok(fs.existsSync(path.join(cfg.suratDir, x.lokasi_file_pdf)), 'berkas PDF tertulis setelah terbit');
    }
    const log = await q("SELECT * FROM audit_log WHERE entitas = 'SURAT_HASIL' ORDER BY audit_id");
    assert.equal(log.length, 2);
    for (const x of log) {
      assert.equal(x.aksi, 'TERBITKAN_SURAT');
      assert.equal(x.aktor, 'STAF');
      assert.equal(x.pengguna_id, db.staf.pengurus);
      assert.equal(x.nilai_sesudah, 'TERBIT');
      assert.equal(x.nilai_sebelum, '-'); // G2 Gambar 6.7
      assert.equal(x.alasan, null);
      assert.doesNotMatch(`${x.nilai_sebelum} ${x.nilai_sesudah} ${x.alasan}`, /\d{16}/);
    }
    const h = await api(srv.url, '/pengurus/surat', { cookie: pengurus });
    assert.match(h.teks, /2 surat terbit/);
    assert.doesNotMatch(h.teks, /data-terbitkan=/);
    for (const x of surat) assert.ok(h.teks.includes(`href="/api/v1/surat/${x.surat_id}/pdf"`));
  });

  await t.test('TC-006 (usulan, REQ-D06): Pemuda LULUS sah mengunduh PDF; isi sesuai tiga kriteria', async () => {
    const r = await api(srv.url, `/pemuda/surat/${P.lulus.id}`, { cookie: cookie.lulus });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'application/pdf');
    assert.match(r.headers.get('content-disposition'), /attachment; filename="?Surat-Keterangan-Hasil-Pelatihan-SKHP-DM-2027-000\d\.pdf"?$/);
    assert.match(r.headers.get('cache-control'), /no-store/);
    assert.equal(r.pdf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(r.pdf.length < 30000, `PDF ringan (${r.pdf.length} byte)`);

    const teks = teksPdf(r.pdf).replace(/\s+/g, ' ');
    const [s] = await q('SELECT nomor_registrasi FROM surat_hasil WHERE pendaftaran_id = ?', [P.lulus.id]);
    assert.match(teks, /SURAT KETERANGAN HASIL PELATIHAN/);
    assert.ok(teks.includes(`Nomor registrasi: ${s.nomor_registrasi}`));
    assert.ok(teks.includes('Lestari Ayu'));
    assert.match(teks, /Total jam pelatihan : 40 JP \(3 \+ 4 \+ 4 \+ 4 \+ 4 \+ 4 \+ 4 \+ 4 \+ 4 \+ 5 JP\)/);
    assert.match(teks, /9 dari 10 sesi/);
    assert.match(teks, /88,50/);
    assert.ok(teks.includes('Dokumen internal Karang Taruna, bukan sertifikat kompetensi.'));
    // Kop memakai profil penyelenggara (REQ-F09, config/desa.js); VIN kosong tidak dicetak.
    assert.ok(teks.includes(cfg.desa.karangTaruna.toUpperCase()), 'kop: nama Karang Taruna');
    assert.ok(teks.includes(cfg.desa.alamat), 'kop: alamat');
    if (!cfg.desa.vin) assert.doesNotMatch(teks, /VIN /);
    assert.equal((teks.match(/sertifikat/gi) || []).length, 1, 'kata "sertifikat" hanya di kalimat penafian');
    assert.doesNotMatch(teks, /\d{16}/);
    for (const n of nik) assert.ok(!teks.includes(n.nik_samaran));

    // Rute G2: GET /api/v1/surat/{surat_id}/pdf. Pemilik mengunduh; Pengurus inti melihat; lainnya ditolak.
    const [{ surat_id: idA }] = await q('SELECT surat_id FROM surat_hasil WHERE pendaftaran_id = ?', [P.lulus.id]);
    const [{ surat_id: idB }] = await q('SELECT surat_id FROM surat_hasil WHERE pendaftaran_id = ?', [P.lulus2.id]);
    const milik = await api(srv.url, `/api/v1/surat/${idA}/pdf`, { cookie: cookie.lulus });
    assert.equal(milik.status, 200);
    assert.match(milik.headers.get('content-disposition'), /^attachment/);
    assert.equal(milik.pdf.subarray(0, 5).toString(), '%PDF-');
    const lihat = await api(srv.url, `/api/v1/surat/${idA}/pdf`, { cookie: pengurus });
    assert.equal(lihat.status, 200);
    assert.match(lihat.headers.get('content-disposition'), /^inline/);
    assert.equal((await api(srv.url, `/api/v1/surat/${idB}/pdf`, { cookie: cookie.lulus })).status, 403);
    assert.equal((await api(srv.url, '/api/v1/surat/999999/pdf', { cookie: cookie.lulus })).status, 403);
    assert.equal((await api(srv.url, '/api/v1/surat/999999/pdf', { cookie: pengurus })).status, 404);
    for (const c of [selektor, instruktur]) assert.equal((await api(srv.url, `/api/v1/surat/${idA}/pdf`, { cookie: c })).status, 403);
    assert.equal((await api(srv.url, `/api/v1/surat/${idA}/pdf`)).status, 401);
  });

  await t.test('REQ-D06 (1): surat tidak tersedia untuk TIDAK_LULUS, belum diterima, atau milik orang lain', async () => {
    for (const k of ['tidakLulus', 'menunggu']) {
      const r = await api(srv.url, `/pemuda/surat/${P[k].id}`, { cookie: cookie[k] });
      assert.equal(r.status, 409, k);
    }
    const lain = await api(srv.url, `/pemuda/surat/${P.lulus2.id}`, { cookie: cookie.lulus });
    assert.equal(lain.status, 403);
    assert.equal(lain.pdf, undefined);
    assert.equal((await fetch(`${srv.url}/pemuda/surat/${P.lulus.id}`, { redirect: 'manual' })).status, 302);

    const st = await api(srv.url, '/pemuda/status', { cookie: cookie.tidakLulus });
    assert.match(st.teks, /Tidak lulus/);
    assert.doesNotMatch(st.teks, /Unduh PDF/);
    const ok = await api(srv.url, '/pemuda/status', { cookie: cookie.lulus });
    assert.match(ok.teks, /Lulus/);
    assert.match(ok.teks, /SKHP\/DM\/2027\/000\d/);
    assert.match(ok.teks, new RegExp(`href="/pemuda/surat/${P.lulus.id}"`));
    assert.match(ok.teks, /bukan sertifikat kompetensi/);
  });

  await t.test('REQ-D06: berkas PDF hilang dibuat ulang dari basis data dengan nomor yang sama', async () => {
    const [s] = await q('SELECT surat_id, lokasi_file_pdf, nomor_registrasi FROM surat_hasil WHERE pendaftaran_id = ?', [P.lulus2.id]);
    fs.rmSync(path.join(cfg.suratDir, s.lokasi_file_pdf));
    const r = await api(srv.url, `/pemuda/surat/${P.lulus2.id}`, { cookie: cookie.lulus2 });
    assert.equal(r.status, 200);
    assert.ok(teksPdf(r.pdf).includes(s.nomor_registrasi));
    assert.ok(fs.existsSync(path.join(cfg.suratDir, s.lokasi_file_pdf)));
    assert.equal((await q("SELECT COUNT(*) n FROM audit_log WHERE aksi = 'TERBITKAN_SURAT'"))[0].n, 2, 'membuka tidak menerbitkan ulang');
  });

  await t.test('Presensi terkunci setelah pengesahan: koreksi lewat batch-sync ditolak per item; halaman menampilkan kunci', async () => {
    const kirim = (items) => api(srv.url, '/api/v1/presensi/batch-sync', { method: 'POST', cookie: instruktur,
      body: { kelas_id: 1, sesi_id: sesi[9], presensi_items: items } });
    const r = await kirim([
      { pendaftaran_id: P.lulus.id, status_hadir: 'HADIR', sync_key: `KOREKSI-${P.lulus.id}-9`, dicatat_pada: '2027-02-05T02:00:00.000Z', alasan_koreksi: 'Salah tekan' },
      { pendaftaran_id: P.tidakLulus.id, status_hadir: 'HADIR', sync_key: `UJI-P${P.tidakLulus.id}-S9`, dicatat_pada: '2027-02-04T02:00:00.000Z' }, // kiriman ulang yang sama
    ]);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.data.presensi_terkunci, true);
    assert.equal(r.json.data.berhasil_disimpan, 0);
    assert.equal(r.json.data.duplikat_dilewati, 1, JSON.stringify(r.json.data) + ' kiriman ulang yang sama tetap dianggap sudah diterima');
    assert.deepEqual(r.json.data.ditolak.map((d) => [d.pendaftaran_id, d.kode]), [[P.lulus.id, 'PRESENSI_TERKUNCI']]);
    assert.match(r.json.data.ditolak[0].pesan, /sudah disahkan/);
    const [p] = await q('SELECT status_hadir FROM presensi WHERE pendaftaran_id = ? AND sesi_id = ?', [P.lulus.id, sesi[9]]);
    assert.equal(p.status_hadir, 'IZIN');
    assert.equal((await q("SELECT COUNT(*) n FROM audit_log WHERE aksi = 'KOREKSI'"))[0].n, 0);

    const h = await api(srv.url, '/instruktur/presensi?kelas=1&sesi=10', { cookie: instruktur });
    assert.equal(h.status, 200);
    assert.match(h.teks, /Presensi terkunci/);
    assert.match(h.teks, /sudah disahkan Rahmat Hidayat \(Pengurus inti\)/);
    // Terkunci: tidak ada kontrol isian sama sekali, status tiap peserta tampil sebagai teks.
    assert.doesNotMatch(h.teks, /<input type="radio"/);
    assert.match(h.teks, /Presensi: <\/span>Izin/);
    assert.doesNotMatch(h.teks, /Semua hadir/, 'tanpa tombol Simpan / Semua hadir');
  });

  await t.test('G2 Gambar 6.1 SuratHasil.batalkan(): Pengurus inti, alasan wajib, final, tercatat di audit', async () => {
    const [s] = await q('SELECT surat_id, nomor_registrasi, lokasi_file_pdf FROM surat_hasil WHERE pendaftaran_id = ?', [P.lulus.id]);
    const batal = (id, body, c = pengurus) => api(srv.url, `/api/v1/surat/${id}/pembatalan`, { method: 'POST', body, cookie: c });
    const alasan = 'Nama peserta salah ketik';

    assert.equal((await batal(s.surat_id, { alasan }, null)).status, 401);
    for (const c of [selektor, instruktur]) assert.equal((await batal(s.surat_id, { alasan }, c)).status, 403);
    assert.equal((await batal(s.surat_id, { alasan }, cookie.lulus)).status, 401, 'Pemuda tidak bisa membatalkan');
    for (const body of [{}, { alasan: '   ' }, { alasan: 5 }]) {
      const r = await batal(s.surat_id, body);
      assert.equal(r.status, 422);
      assert.equal(r.json.error.code, 'ERR_REASON_MANDATORY');
    }
    for (const x of ['a'.repeat(256), 'NIK 3302 1228 1005 0012']) {
      const r = await batal(s.surat_id, { alasan: x });
      assert.equal(r.status, 400);
      assert.equal(r.json.error.field, 'alasan');
    }
    for (const id of [999999, 'abc']) assert.equal((await batal(id, { alasan })).status, 404);
    assert.equal((await q("SELECT COUNT(*) n FROM surat_hasil WHERE status_surat = 'DIBATALKAN'"))[0].n, 0);

    // Dua pembatalan bersamaan: hanya satu yang berhasil dan tercatat.
    const dua = await Promise.all([batal(s.surat_id, { alasan: `  ${alasan} ` }), batal(s.surat_id, { alasan })]);
    assert.deepEqual(dua.map((r) => r.status).sort(), [200, 409]);
    assert.deepEqual(dua.find((r) => r.status === 200).json.data,
      { surat_id: s.surat_id, pendaftaran_id: P.lulus.id, nomor_registrasi: s.nomor_registrasi, status_surat: 'DIBATALKAN' });
    assert.equal(dua.find((r) => r.status === 409).json.error.code, 'ERR_LETTER_REVOKED');
    const log = await q("SELECT * FROM audit_log WHERE aksi = 'BATALKAN_SURAT'");
    assert.equal(log.length, 1);
    assert.deepEqual([log[0].aktor, log[0].pengguna_id, log[0].entitas, log[0].entitas_id, log[0].nilai_sebelum, log[0].nilai_sesudah, log[0].alasan],
      ['STAF', db.staf.pengurus, 'SURAT_HASIL', s.surat_id, 'TERBIT', 'DIBATALKAN', alasan]);

    // PDF tidak bisa dibuka siapa pun, walau berkas arsip masih ada; surat tidak bisa diterbitkan ulang.
    assert.ok(fs.existsSync(path.join(cfg.suratDir, s.lokasi_file_pdf)));
    for (const c of [cookie.lulus, pengurus]) {
      const r = await api(srv.url, `/api/v1/surat/${s.surat_id}/pdf`, { cookie: c });
      assert.equal(r.status, 409);
      assert.equal(r.json.error.code, 'ERR_LETTER_REVOKED');
    }
    const unduh = await api(srv.url, `/pemuda/surat/${P.lulus.id}`, { cookie: cookie.lulus });
    assert.equal(unduh.status, 409);
    assert.match(unduh.teks, /Surat dibatalkan/);
    const ulang = await api(srv.url, '/api/v1/surat', { method: 'POST', body: { pendaftaran_id: P.lulus.id }, cookie: pengurus });
    assert.equal(ulang.status, 409);
    assert.match(ulang.json.error.message, /tidak bisa diterbitkan ulang/);

    // Tampilan: status Pemuda, halaman Surat, Kelulusan, dan Jejak audit.
    const st = await api(srv.url, '/pemuda/status', { cookie: cookie.lulus });
    assert.match(st.teks, /Surat ini sudah dibatalkan/);
    assert.doesNotMatch(st.teks, /Unduh PDF/);
    const h = await api(srv.url, '/pengurus/surat', { cookie: pengurus });
    assert.match(h.teks, /1 surat terbit · 1 dibatalkan/);
    assert.equal((h.teks.match(/data-batalkan="/g) || []).length, 1, 'tombol hanya untuk surat yang masih terbit');
    const kel = await api(srv.url, '/pengurus/kelulusan?kelas=1', { cookie: pengurus });
    assert.match(kel.teks, /Dibatalkan/);
    assert.ok(!kel.teks.includes(`/api/v1/surat/${s.surat_id}/pdf`));
    const a = await api(srv.url, '/pengurus/audit?jenis=surat', { cookie: pengurus });
    assert.match(a.teks, /Membatalkan surat/);
    assert.ok(a.teks.includes(alasan));

    // Surat peserta lain tidak ikut berubah.
    assert.equal((await api(srv.url, `/pemuda/surat/${P.lulus2.id}`, { cookie: cookie.lulus2 })).status, 200);
  });

  await t.test('Jejak audit: baris dengan nama lama (sebelum disamakan dengan G2) tetap tampil lengkap dan ikut tersaring', async () => {
    const [s] = await q('SELECT surat_id FROM surat_hasil WHERE pendaftaran_id = ?', [P.lulus2.id]);
    const [e] = await q('SELECT evaluasi_id FROM evaluasi_praktik WHERE pendaftaran_id = ?', [P.lulus2.id]);
    const [p] = await q('SELECT presensi_id FROM presensi WHERE pendaftaran_id = ? LIMIT 1', [P.lulus2.id]);
    const LAMA = [['surat', 'SURAT', s.surat_id, 'TERBITKAN_SURAT', 'Menerbitkan surat'],
      ['nilai', 'EVALUASI', e.evaluasi_id, 'SAHKAN', 'Mengesahkan hasil'],
      ['presensi', 'PRESENSI', p.presensi_id, 'KOREKSI_PRESENSI', 'Mengoreksi presensi']];
    for (const [jenis, entitas, id, aksi, label] of LAMA) {
      const r = await q(`INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, waktu_aksi)
                         VALUES ('STAF', ?, ?, ?, ?, '2027-02-05 05:00:00')`, [db.staf.pengurus, entitas, id, aksi]);
      const { teks } = await api(srv.url, `/pengurus/audit?jenis=${jenis}`, { cookie: pengurus });
      const mulai = teks.indexOf(`data-audit="${r.insertId}"`);
      assert.ok(mulai > 0, `${entitas} ikut filter ${jenis}`);
      const lanjut = teks.indexOf('data-audit="', mulai + 12);
      const baris = teks.slice(mulai, lanjut > 0 ? lanjut : undefined);
      assert.ok(baris.includes(label), label);
      assert.ok(baris.includes(P.lulus2.nama), `${entitas}: nama peserta tampil`);
    }
  });

  await t.test('keluar: sesi Pemuda berakhir dan kembali ke halaman masuk Pemuda', async () => {
    const res = await fetch(srv.url + '/keluar', { method: 'POST', headers: { Cookie: cookie.menunggu }, redirect: 'manual' });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/pemuda/masuk');
    assert.equal((await api(srv.url, '/api/v1/pemuda/saya', { cookie: cookie.menunggu })).status, 401);
  });
});
