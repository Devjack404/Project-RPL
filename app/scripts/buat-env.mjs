// Membuat .env dari .env.example dengan rahasia acak. Tidak menimpa .env yang sudah ada.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

if (existsSync('.env')) {
  console.log('.env sudah ada, tidak diubah.');
  process.exit(0);
}
const acak = (n = 32) => randomBytes(n).toString('base64');
const sandi = () => randomBytes(18).toString('base64url');
const isi = {
  DB_PASSWORD: sandi(), DB_MIGRASI_PASSWORD: sandi(),
  SESSION_SECRET: acak(48), NIK_ENC_KEY: acak(), NIK_HMAC_KEY: acak(),
  SEED_STAFF_PASSWORD: sandi().slice(0, 12),
};
const teks = readFileSync('.env.example', 'utf8').replace(/^([A-Z_]+)=$/gm, (b, k) => (k in isi ? `${k}=${isi[k]}` : b));
writeFileSync('.env', teks, { mode: 0o600 });
console.log('.env dibuat dengan rahasia acak. Sandi akun staf contoh ada di SEED_STAFF_PASSWORD.');
