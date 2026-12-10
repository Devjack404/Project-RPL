// Kriptografi server (node:crypto, tanpa modul native):
// - Argon2id untuk sandi staf dan PIN (G1 5.4), disimpan dalam format PHC standar.
// - AES-256-GCM untuk nik_enkripsi, HMAC-SHA256 berkunci untuk nik_hash (G1 4.4).
const crypto = require('node:crypto');

// Parameter minimum OWASP untuk Argon2id: m = 19 MiB, t = 2, p = 1.
const ARGON = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };

function b64(buf) { return buf.toString('base64').replace(/=+$/, ''); }

function argon2(message, nonce, p) {
  return new Promise((resolve, reject) => {
    crypto.argon2('argon2id', { message, nonce, ...p }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** Hash sandi/PIN → "$argon2id$v=19$m=19456,t=2,p=1$<garam>$<hash>". */
async function hashRahasia(teks) {
  const garam = crypto.randomBytes(16);
  const hasil = await argon2(teks, garam, ARGON);
  return `$argon2id$v=19$m=${ARGON.memory},t=${ARGON.passes},p=${ARGON.parallelism}$${b64(garam)}$${b64(hasil)}`;
}

/** Cocokkan teks dengan hash PHC. Waktu perbandingan tetap. */
async function cocokRahasia(teks, phc) {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(phc || '');
  if (!m) return false;
  const harap = Buffer.from(m[5], 'base64');
  const hasil = await argon2(teks, Buffer.from(m[4], 'base64'), {
    memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]), tagLength: harap.length,
  });
  return hasil.length === harap.length && crypto.timingSafeEqual(hasil, harap);
}

// Hash tiruan agar waktu jawaban login sama saat nama pengguna tidak ada.
let hashTiruan;
async function cocokTiruan(teks) {
  hashTiruan = hashTiruan || await hashRahasia('tiruan-' + crypto.randomUUID());
  await cocokRahasia(teks, hashTiruan);
  return false;
}

const VERSI_ENKRIPSI = 1;

/** NIK → [versi 1 byte | iv 12 | tag 16 | ciphertext 16] = 45 byte (muat di VARBINARY(64)). */
function enkripsiNik(nik, kunci) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', kunci, iv);
  const isi = Buffer.concat([c.update(nik, 'utf8'), c.final()]);
  return Buffer.concat([Buffer.from([VERSI_ENKRIPSI]), iv, c.getAuthTag(), isi]);
}

/** Hanya dipakai server untuk halaman detail Selektor (REQ-N01). */
function dekripsiNik(buf, kunci) {
  if (buf[0] !== VERSI_ENKRIPSI) throw new Error('Versi enkripsi NIK tidak dikenal');
  const d = crypto.createDecipheriv('aes-256-gcm', kunci, buf.subarray(1, 13));
  d.setAuthTag(buf.subarray(13, 29));
  return Buffer.concat([d.update(buf.subarray(29)), d.final()]).toString('utf8');
}

/** Sidik jari NIK: HMAC-SHA256 hex 64 karakter (kolom nik_hash). */
function hashNik(nik, kunci) {
  return crypto.createHmac('sha256', kunci).update(nik, 'utf8').digest('hex');
}

// Kode peserta acak "DM-XXXXXX" tanpa huruf/angka yang mirip (0/O, 1/I/L).
const ABJAD_KODE = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
function buatKodePeserta() {
  let s = '';
  for (let i = 0; i < 6; i += 1) s += ABJAD_KODE[crypto.randomInt(ABJAD_KODE.length)];
  return 'DM-' + s;
}

module.exports = {
  hashRahasia, cocokRahasia, cocokTiruan, enkripsiNik, dekripsiNik, hashNik, buatKodePeserta,
};
