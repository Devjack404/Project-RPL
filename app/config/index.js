// Konfigurasi dari variabel lingkungan (.env). Rahasia hanya dibaca di server
// dan tidak pernah dikirim ke peramban.
const path = require('node:path');
const desa = require('./desa');

const env = process.env;
const produksi = env.NODE_ENV === 'production';

function kunci32(nama) {
  const nilai = env[nama];
  if (!nilai) return null;
  const buf = Buffer.from(nilai, 'base64');
  if (buf.length !== 32) throw new Error(`${nama} harus 32 byte dalam base64 (jalankan: npm run env).`);
  return buf;
}

function db(user, password, database) {
  return {
    socketPath: env.DB_SOCKET || undefined,
    host: env.DB_SOCKET ? undefined : (env.DB_HOST || '127.0.0.1'),
    port: env.DB_SOCKET ? undefined : Number(env.DB_PORT || 3306),
    user,
    password,
    database,
  };
}

const config = {
  produksi,
  port: Number(env.PORT) || 3000,
  // Zona waktu untuk "tanggal hari ini" (hitung usia) dan tampilan jam. Basis data menyimpan UTC.
  zonaWaktu: env.APP_TZ || 'Asia/Jakarta',
  trustProxy: env.TRUST_PROXY ? (Number.isNaN(Number(env.TRUST_PROXY)) ? env.TRUST_PROXY : Number(env.TRUST_PROXY)) : false,

  db: db(env.DB_USER || 'dayamuda_app', env.DB_PASSWORD, env.DB_NAME || 'dayamuda'),
  dbMigrasi: db(env.DB_MIGRASI_USER || 'dayamuda_migrasi', env.DB_MIGRASI_PASSWORD, env.DB_NAME || 'dayamuda'),
  dbNamaUji: env.DB_NAME_UJI || 'dayamuda_uji',
  dbAppHost: env.DB_APP_HOST || 'localhost',

  sesi: {
    rahasia: env.SESSION_SECRET,
    nama: 'dm.sid',
    umurMs: Number(env.SESSION_HOURS || 8) * 60 * 60 * 1000,
    // Cookie Secure butuh HTTPS. Bawaan: aktif di produksi.
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : produksi,
  },

  kunci: {
    nikEnkripsi: kunci32('NIK_ENC_KEY'),
    nikHmac: kunci32('NIK_HMAC_KEY'),
  },

  // TODO(produksi): G1 5.4 menetapkan 3 pengajuan per 10 menit per IP. Selama pengembangan jendelanya
  // 1 menit (keputusan Deveror, 10 Des 2026). Sebelum rilis, set RATE_LIMIT_WINDOW_MENIT=10 atau ubah bawaan ini.
  batasDaftar: {
    maks: Number(env.RATE_DAFTAR_MAKS || 3),
    menit: Number(env.RATE_LIMIT_WINDOW_MENIT || 1),
    get jendelaMs() { return this.menit * 60 * 1000; },
  },
  batasMasuk: { maks: 5, jendelaMs: 15 * 60 * 1000 },

  // Folder berkas PDF Surat Keterangan Hasil Pelatihan (REQ-D06). Di luar public/: hanya diunduh lewat
  // /pemuda/surat/{id} setelah pemeriksaan pemilik. Berkas yang hilang dibuat ulang dari basis data.
  suratDir: env.SURAT_DIR || path.join(__dirname, '..', 'storage', 'surat'),

  desa,
};

/** Hentikan server lebih awal bila rahasia wajib belum diisi. */
function pastikanRahasia(cfg = config) {
  const kurang = [];
  if (!cfg.sesi.rahasia || cfg.sesi.rahasia.length < 32) kurang.push('SESSION_SECRET (≥32 karakter)');
  if (!cfg.kunci.nikEnkripsi) kurang.push('NIK_ENC_KEY');
  if (!cfg.kunci.nikHmac) kurang.push('NIK_HMAC_KEY');
  if (!cfg.db.password) kurang.push('DB_PASSWORD');
  if (kurang.length) {
    throw new Error(`Variabel lingkungan belum diisi: ${kurang.join(', ')}. Salin .env.example ke .env atau jalankan: npm run env`);
  }
}

module.exports = { config, pastikanRahasia };
