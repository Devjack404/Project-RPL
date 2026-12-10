// Alat bantu uji integrasi: basis data uji terpisah (DB_NAME_UJI), dibuat ulang tiap berkas uji.
// Butuh MariaDB berjalan dan akun migrasi dari .env (npm run db:siapkan).
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { config } = require('../config');
const { buatPool } = require('../db/pool');
const { migrasi, ulangDatabase } = require('../db/migrasi');
const { isiContoh } = require('../db/isi');
const { buatApp } = require('../app');

const SANDI_UJI = 'sandi-uji-rahasia';
const adaDb = Boolean(config.dbMigrasi.password && config.db.password);

/** Konfigurasi uji: kunci acak sendiri, batas pengajuan longgar kecuali diminta. */
function cfgUji(ubah = {}) {
  return {
    ...config,
    produksi: false,
    sesi: { ...config.sesi, rahasia: crypto.randomBytes(48).toString('base64'), cookieSecure: false },
    kunci: { nikEnkripsi: crypto.randomBytes(32), nikHmac: crypto.randomBytes(32) },
    batasDaftar: { maks: 1000, menit: 1, jendelaMs: 60 * 1000 },
    suratDir: fs.mkdtempSync(path.join(os.tmpdir(), 'dayamuda-surat-')),
    ...ubah,
  };
}

async function siapkanDb() {
  const { database, ...koneksi } = config.dbMigrasi;
  const nama = config.dbNamaUji;
  await ulangDatabase(koneksi, nama);
  await migrasi(koneksi, nama, { appUser: config.db.user, appHost: config.dbAppHost });
  const poolMigrasi = buatPool({ ...koneksi, database: nama }, { connectionLimit: 3 });
  const poolApp = buatPool({ ...config.db, database: nama }, { connectionLimit: 5 });
  const staf = await isiContoh(poolMigrasi, { sandi: SANDI_UJI });
  return { poolApp, poolMigrasi, staf, tutup: () => Promise.all([poolApp.end(), poolMigrasi.end()]) };
}

/** Jalankan app di port acak. */
function jalankan(pool, cfg, jam) {
  const app = buatApp({ pool, cfg, jam, log: { error() {} } });
  return new Promise((ok) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${server.address().port}`;
      ok({ url, tutup: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) });
    });
  });
}

/**
 * Teks dari PDF buatan pdfkit (font standar): buka stream FlateDecode lalu ambil string hex di operator TJ.
 * Cukup untuk memeriksa isi surat di pengujian tanpa pustaka pembaca PDF.
 */
function teksPdf(buf) {
  const s = buf.toString('latin1');
  const baris = [];
  for (const m of s.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let isi = Buffer.from(m[1], 'latin1');
    try { isi = zlib.inflateSync(isi); } catch { /* stream tidak dimampatkan */ }
    for (const tj of isi.toString('latin1').matchAll(/\[(.*?)\] TJ/g)) {
      baris.push([...tj[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => Buffer.from(h[1], 'hex').toString('latin1')).join(''));
    }
  }
  return baris.join('\n');
}

/** POST/GET JSON dengan cookie opsional. */
async function api(url, jalur, { method = 'GET', body, cookie } = {}) {
  const res = await fetch(url + jalur, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const tipe = res.headers.get('content-type') || '';
  if (tipe.startsWith('application/pdf')) {
    const pdf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, json: null, teks: '', pdf, headers: res.headers, cookie: null };
  }
  const teks = await res.text();
  let json = null;
  try { json = JSON.parse(teks); } catch { /* bukan JSON */ }
  const setCookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  return { status: res.status, json, teks, headers: res.headers, cookie: setCookie || null };
}

/** NIK sintetis yang lolos REQ-D04 untuk tanggal lahir & jenis kelamin tertentu. */
function buatNik(tanggalLahir, jk, { kecamatan = '330212', urut = '0012' } = {}) {
  const [y, m, d] = tanggalLahir.split('-').map(Number);
  return kecamatan + String(d + (jk === 'P' ? 40 : 0)).padStart(2, '0') + String(m).padStart(2, '0')
    + String(y % 100).padStart(2, '0') + urut;
}

let urutan = 100;
/** Isi formulir lengkap yang valid; urut NIK berbeda tiap panggilan agar tidak dobel. */
function isian(ubah = {}) {
  urutan += 1;
  const tanggal = ubah.tanggal_lahir || '2005-10-28';
  const jk = ubah.jenis_kelamin || 'L';
  return {
    kelas_id: 1,
    nama: 'Budi Santoso',
    nik: buatNik(tanggal, jk, { urut: String(urutan).padStart(4, '0') }),
    tanggal_lahir: tanggal,
    jenis_kelamin: jk,
    dusun_rw: 'Dusun II / RW 03',
    no_wa: '081234567890',
    pin: '604281',
    persetujuan_data: true,
    ...ubah,
  };
}

module.exports = { adaDb, cfgUji, siapkanDb, jalankan, api, buatNik, isian, teksPdf, SANDI_UJI };
