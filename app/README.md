# DayaMuda · aplikasi web

Express 5 + EJS + Tailwind (token Material Design 3) + Alpine.js + MariaDB. API JSON dengan cookie sesi (tanpa Bearer).
Slice yang sudah tersambung ke basis data: **pendaftaran** (`/pendaftaran`, `POST /api/v1/pendaftaran`),
**login staf** (`/masuk`, `/keluar`) dan **antrean seleksi** (`/selektor/antrean`, `PATCH /api/v1/seleksi/{id}`).
**presensi Instruktur offline-first** (`/instruktur/presensi`, `POST /api/v1/presensi/batch-sync`).
Hanya halaman status pemuda yang masih memakai data contoh (`lib/sample-data.js`).

## Menjalankan pertama kali

```bash
sudo systemctl enable --now mariadb     # MariaDB sudah terpasang, tinggal dinyalakan
npm install
npm run env                             # membuat .env berisi sandi DB & kunci acak (tidak menimpa .env lama)
npm run -s db:siapkan | sudo mariadb    # sekali saja: buat database + akun migrasi + akun aplikasi
npm run db:migrasi                      # buat tabel E-01..E-09 + trigger audit + hak akses akun aplikasi
npm run db:isi                          # data contoh: 5 akun staf + 2 kelas DIBUKA × 10 sesi
npm test                                # uji unit + integrasi (memakai database terpisah dayamuda_uji)
npm run dev                             # http://localhost:3000/pendaftaran
```

Sandi semua akun staf contoh (`pengurus`, `selektor`, `selektor2`, `instruktur`, `instruktur2`) ada di `SEED_STAFF_PASSWORD` dalam `.env`.
`npm run db:ulang` mengosongkan dan membuat ulang database pengembangan (lalu jalankan `db:isi`).

## Struktur

| Folder | Isi |
|---|---|
| `config/` | Konfigurasi dari `.env`; profil desa (`desa.js`, pengaturan server REQ-F09) |
| `db/migrations/` | SQL skema (`001_skema.sql`) dan trigger audit append-only (`002_…`) |
| `db/` | `pool.js` (koneksi), `migrasi.js`, `siapkan.js` (SQL akun), `isi.js` (data contoh) |
| `lib/` | `aturan.js` (REQ-D03 usia, REQ-D04 NIK), `keamanan.js` (Argon2id, AES-256-GCM, HMAC), `waktu.js` |
| `middleware/` | sesi cookie (disimpan di tabel `sesi_login`), peran (`wajibPeran`), penanganan galat |
| `services/` | logika bisnis (`pendaftaran.js`, `kelas.js`) |
| `routes/` | `api.js` (`/api/v1/...`), `halaman.js` (EJS) |
| `test/` | `node:test`; integrasi butuh MariaDB berjalan |
| `views/`, `public/`, `src/css/` | tampilan (partial EJS, Alpine, Tailwind M3) |

## API yang sudah ada

| Endpoint | Akses | Catatan |
|---|---|---|
| `GET /api/v1/kesehatan` | publik | server + basis data |
| `GET /api/v1/kelas` | publik | kelas DIBUKA / KUOTA_PENUH + jumlah disetujui |
| `POST /api/v1/pendaftaran` | publik; cookie Selektor bila dibantu | G1 5.5 API 1; 201 / 400 `ERR_INVALID_NIK` / 400 `ERR_AGE_OUT_OF_RANGE` / 400 `ERR_VALIDATION` / 409 `ERR_DUPLICATE_REGISTRATION` / 409 `ERR_CLASS_NOT_OPEN` / 409 `ERR_PIN_MISMATCH` / 422 `ERR_DATA_CONSENT_REQUIRED` / 429 `ERR_TOO_MANY_REQUESTS` |
| `POST /api/v1/auth/masuk`, `POST /api/v1/auth/keluar`, `GET /api/v1/auth/saya` | staf | dikunci 5× gagal / 15 menit |
| `GET /api/v1/seleksi?kelas_id=` | Selektor, Pengurus inti | antrean DIAJUKAN urut `created_at` naik; NIK hanya samaran |
| `PATCH /api/v1/seleksi/{id}` | Selektor | G1 5.5 API 2; `{ "keputusan": "SETUJUI" }` atau `{ "keputusan": "TOLAK", "alasan_penolakan": "…" }`; 200 / 403 `ERR_FORBIDDEN_ROLE` / 404 / 409 `ERR_QUOTA_FULL` / 409 `ERR_ALREADY_DECIDED` / 409 `ERR_CLASS_NOT_OPEN` / 422 `ERR_REASON_MANDATORY` |

## Halaman staf

| Halaman | Akses | Catatan |
|---|---|---|
| `/masuk` | publik | login staf; `?ke=` hanya menerima jalur di situs ini |
| `POST /keluar` | staf | hapus sesi lalu kembali ke `/masuk` |
| `/selektor/antrean?kelas=` | Selektor; Pengurus inti hanya lihat | kuota terisi, antrean, Setujui/Tolak (dialog), galat 409 dari server |
| `/selektor/antrean/{id}` | Selektor; Pengurus inti hanya lihat | **NIK utuh hanya untuk Selektor** (REQ-N01), tiap pembukaan dicatat `LIHAT_NIK` di audit; Pengurus melihat NIK samaran |
| `/instruktur/presensi?kelas=&sesi=` | Instruktur (kelas BERJALAN yang diampu) | peserta DISETUJUI (nama saja), 10 sesi; tersimpan di HP (IndexedDB) lalu dikirim saat ada sinyal |

Belum login → dialihkan ke `/masuk?ke=…`; peran lain → 403. Login Pemuda (REQ-F06) belum dikerjakan.

## Presensi offline (REQ-F03, REQ-N02)

Island kecil, tanpa kerangka besar: `public/js/pages/presensi.js` (modul ES + Alpine store) memakai `idb` (`/vendor/idb.js`) dan Service Worker `/sw.js`.
Presensi disimpan dulu di IndexedDB (`antrean`, berisi `sync_key` unik per peserta per sesi; tanpa NIK), lalu dikirim satu paket per sesi
ke `POST /api/v1/presensi/batch-sync` saat event `online`, tombol Sinkronkan, atau cek tiap 10 detik. Data di HP dihapus hanya setelah server menjawab sukses.
Server (`services/presensi.js`) mengunci baris kelas per paket, melewati `sync_key` yang sudah ada, menolak per item
(`BUKAN_PESERTA_KELAS`, `STATUS_TIDAK_VALID`, …), dan memperlakukan perubahan status pada pasangan pendaftaran–sesi yang sudah ada sebagai
koreksi: wajib `alasan_koreksi`, tercatat di audit (`KOREKSI_PRESENSI`). Galat: 400 `ERR_INVALID_BATCH_PAYLOAD`, 403 `ERR_NOT_CLASS_INSTRUCTOR`,
409 `ERR_CLASS_NOT_RUNNING`, 409 `ERR_SESSION_NOT_STARTED`. Di mode pengembangan ada tombol "Sinyal" di halaman untuk meniru offline.
`npm run db:isi` membuat kelas *Barista Kopi Lokal* (BERJALAN, 24 peserta, sesi 1–5 terisi) agar presensi bisa dicoba. Uji: `test/presensi.test.js` (TC-003).
Service Worker butuh HTTPS di server produksi (di `localhost` boleh HTTP).

## Kuota (REQ-D01)

`services/seleksi.js` memakai satu transaksi per keputusan dengan urutan kunci tetap: `kelas_pelatihan … FOR UPDATE`, lalu baris pendaftaran.
Jumlah DISETUJUI dihitung dengan bacaan berkunci, jadi dua Selektor yang menekan Setujui bersamaan di posisi 29 diproses berurutan:
satu berhasil, yang lain 409 `ERR_QUOTA_FULL`. Peserta terakhir mengubah kelas ke `KUOTA_PENUH` dan menolak sisa antrean
(aktor audit `SISTEM`, aksi `TOLAK_OTOMATIS`) di transaksi yang sama. Uji: `test/seleksi.test.js` (TC-001, TC-005).

Galat selalu `{ "status": "error", "error": { "code", "message", "field"? } }`. Pesan galat tidak pernah memuat NIK.

## Keamanan yang sudah diterapkan

- NIK: `nik_enkripsi` (AES-256-GCM), `nik_hash` (HMAC-SHA256 berkunci, UNIQUE), `nik_samaran`. Kunci di `.env`; **jangan diganti setelah ada data**.
- PIN dan sandi: Argon2id (`node:crypto`, m=19 MiB, t=2, p=1), format PHC.
- `audit_log`: akun aplikasi hanya `SELECT, INSERT`; trigger menolak `UPDATE/DELETE` untuk semua akun; CHECK menolak 16 angka berurutan.
- Cookie `dm.sid`: HttpOnly, SameSite=Strict, Secure di produksi. API yang mengubah data wajib `Content-Type: application/json`.
- Batas pendaftaran publik: 3 pengajuan berhasil per **1 menit** per IP selama pengembangan (`RATE_LIMIT_WINDOW_MENIT`). **TODO sebelum produksi:** kembalikan ke 10 menit sesuai G1 5.4.
- Helmet (CSP, dll.). CSP masih mengizinkan `'unsafe-eval'` karena Alpine build standar membutuhkannya.
- Query selalu berparameter; parameter tidak pernah ditulis di log galat (`logParam: false`).

## Tampilan

- Token warna: `npm run tokens` membangkitkan `theme/m3-colors.json` dari seed `#0061A4` (+ success/warning).
- Komponen (partial EJS): `views/partials/` · katalog di `/komponen`.
- Label status Bahasa Indonesia: `lib/labels.js` (kode enum tidak tampil ke pengguna).
- Chip "keadaan contoh" di atas halaman hanya untuk meninjau tampilan prototipe.
