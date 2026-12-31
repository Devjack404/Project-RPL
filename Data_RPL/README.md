# DayaMuda · aplikasi web

Express 5 + EJS + Tailwind (token Material Design 3) + Alpine.js + MariaDB. API JSON dengan cookie sesi (tanpa Bearer).
Slice yang sudah tersambung ke basis data: **pendaftaran** (`/pendaftaran`, `POST /api/v1/pendaftaran`),
**login staf** (`/staf/masuk`, `/keluar`) dan **antrean seleksi** (`/selektor/antrean`, `PATCH /api/v1/seleksi/{id}`).
**presensi Instruktur offline-first** (`/instruktur/presensi`, `POST /api/v1/presensi/batch-sync`), **nilai dan kelulusan**
(`/instruktur/nilai`, `/pengurus/kelulusan`), **akses Pemuda** (`/pemuda/masuk`, `/pemuda/status`) dan
**Surat Keterangan Hasil Pelatihan PDF** (`/pengurus/surat`, `POST /api/v1/surat`, `GET /api/v1/surat/{id}/pdf`), **mengundurkan diri**
(REQ-F08), **laporan ringkas** (REQ-F07, `/pengurus/laporan`), **peringatan peserta < 20** (REQ-F10), dan **lupa PIN** (`/selektor/peserta`, `PUT /api/v1/peserta/{id}/pin`).

Acuan utama: G1 (SRS) dan G2 (desain). Fitur G1 dipakai kecuali bertentangan dengan G2 (G2 menang); fitur yang tidak ada di
keduanya tidak ditambahkan. Nama rute mengikuti legenda G2 Gambar 6.3. Masuk dipisah per jenis pengguna: staf hanya lewat
`POST /api/v1/auth/masuk-staf`, Pemuda hanya lewat `POST /api/v1/auth/masuk-peserta` (alias lama `/auth/masuk` dan
`/auth/pemuda/masuk` dihapus 16 Des 2026). Halamannya setara: staf di `/staf/masuk`, Pemuda di `/pemuda/masuk`
(halaman lama `/masuk` dihapus 16 Des 2026, kini 404). Pendaftaran tetap satu rute `POST /api/v1/pendaftaran` untuk publik dan
Selektor, sesuai G1 5.5 API 1 dan legenda G2 (peran "publik, Selektor"); bedanya (batas laju, `didaftarkan_oleh`, aktor audit)
ditentukan dari cookie Selektor di `services/pendaftaran.js`, dan pemeriksaan NIK serta usia hanya ada di satu tempat.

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

### CSS dan cache browser

`public/css/app.css` adalah hasil build Tailwind dari `src/css/app.css` dan **tidak ikut Git** (ada di `.gitignore`), jadi clone baru wajib membangunnya:

| Perintah            | Yang terjadi                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------- |
| `npm run dev`       | build CSS sekali, lalu Tailwind `--watch` + server `node --watch` (CSS dan kode server otomatis diperbarui) |
| `npm start`         | `prestart` membangun CSS dulu, lalu menjalankan server                                                      |
| `npm run build:css` | build CSS saja (mis. sesudah `git pull` saat server sudah jalan)                                            |

CSS dan JS dimuat dengan sidik versi (`/css/app.css?v=…`, `lib/aset.js`), jadi browser dan Service Worker
presensi (`public/js/sw.js`) langsung memakai berkas terbaru tanpa hapus cache. Bila tampilan tetap terlihat
"polos" (tanpa gaya) setelah memperbarui kode lama, muat ulang halaman sekali (Ctrl+Shift+R).

Sandi semua akun staf contoh (`pengurus`, `selektor`, `selektor2`, `instruktur`, `instruktur2`) ada di `SEED_STAFF_PASSWORD` dalam `.env`.
`npm run db:ulang` mengosongkan dan membuat ulang database pengembangan (lalu jalankan `db:isi`).

## Struktur

| Folder                          | Isi                                                                                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `config/`                       | Konfigurasi dari `.env`; profil desa (`desa.js`, pengaturan server REQ-F09)                                                                     |
| `db/migrations/`                | SQL skema (`001_skema.sql`), trigger audit append-only (`002_…`), `003_…` + `004_…` (kolom `deskripsi` kelas sempat ditambah lalu dihapus lagi) |
| `db/`                           | `pool.js` (koneksi), `migrasi.js`, `siapkan.js` (SQL akun), `isi.js` (data contoh)                                                              |
| `lib/`                          | `aturan.js` (REQ-D03 usia, REQ-D04 NIK), `keamanan.js` (Argon2id, AES-256-GCM, HMAC), `waktu.js`                                                |
| `middleware/`                   | sesi cookie (disimpan di tabel `sesi_login`), peran (`wajibPeran`), penanganan galat                                                            |
| `services/`                     | logika bisnis (`pendaftaran.js`, `kelas.js`, `seleksi.js`, `presensi.js`, `evaluasi.js`, `pemuda.js`, `surat.js`, `laporan.js`)                 |
| `routes/`                       | `api.js` (`/api/v1/...`), `halaman.js` (EJS)                                                                                                    |
| `test/`                         | `node:test`; integrasi butuh MariaDB berjalan                                                                                                   |
| `views/`, `public/`, `src/css/` | tampilan (partial EJS, Alpine, Tailwind M3)                                                                                                     |

## API yang sudah ada

| Endpoint                                                                            | Akses                                           | Catatan                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/kesehatan`                                                             | publik                                          | server + basis data                                                                                                                                                                                                                                                                                                                                                                   |
| `GET /api/v1/kelas`                                                                 | publik                                          | kelas DIBUKA / KUOTA_PENUH + jumlah disetujui                                                                                                                                                                                                                                                                                                                                         |
| `POST /api/v1/pendaftaran`                                                          | publik; cookie Selektor bila dibantu            | G1 5.5 API 1; 201 / 400 `ERR_INVALID_NIK` / 400 `ERR_AGE_OUT_OF_RANGE` / 400 `ERR_VALIDATION` / 409 `ERR_DUPLICATE_REGISTRATION` / 409 `ERR_CLASS_NOT_OPEN` / 409 `ERR_PIN_MISMATCH` / 422 `ERR_DATA_CONSENT_REQUIRED` / 429 `ERR_TOO_MANY_REQUESTS`                                                                                                                                  |
| `POST /api/v1/auth/masuk-staf`, `POST /api/v1/auth/keluar`, `GET /api/v1/auth/saya` | staf                                            | dikunci 5× gagal / 15 menit                                                                                                                                                                                                                                                                                                                                                           |
| `POST /api/v1/auth/masuk-peserta`                                                   | publik                                          | REQ-F06: `{ "kode_peserta": "DM-7K3Q9P", "pin": "604281" }`; 200 / 400 `ERR_VALIDATION` / 401 `ERR_INVALID_CREDENTIALS` / 429 `ERR_LOGIN_LOCKED` (5× PIN salah / 15 menit per kode)                                                                                                                                                                                                   |
| `GET /api/v1/pemuda/saya`                                                           | Pemuda                                          | semua pendaftaran milik sendiri: status, alasan tolak, presensi 10 sesi, nilai, hasil, surat. Tanpa NIK / tanggal lahir                                                                                                                                                                                                                                                               |
| `GET /api/v1/pemuda/pendaftaran/{id}`                                               | Pemuda                                          | satu pendaftaran; milik orang lain **atau tidak ada** → 403 `ERR_FORBIDDEN_OWNER` (jawaban sama, cegah IDOR)                                                                                                                                                                                                                                                                          |
| `PUT /api/v1/peserta/{id}/pin`                                                      | Selektor                                        | lupa PIN (keputusan sementara di luar G1, lihat di bawah): `{ "pin_baru": "583920", "ulangi_pin": "583920" }`; 200 (kunci login dibuka) / 400 `ERR_VALIDATION` (`pin_baru`: bukan 6 angka / terlalu mudah) / 400 `ERR_PIN_CONFIRMATION_MISMATCH` (`ulangi_pin`) / 403 `ERR_FORBIDDEN_ROLE` / 404 `ERR_NOT_FOUND`                                                                      |
| `GET /api/v1/seleksi?kelas_id=`                                                     | Selektor, Pengurus inti                         | antrean DIAJUKAN urut `created_at` naik; NIK hanya samaran                                                                                                                                                                                                                                                                                                                            |
| `PUT /api/v1/evaluasi/{pendaftaran_id}/nilai`                                       | Instruktur kelas itu                            | REQ-F04: `{ "nilai_praktik": "74,90" }`; 200 / 400 `ERR_VALIDATION` / 403 / 409 `ERR_FINAL_SESSION_NOT_STARTED` / 409 `ERR_NOT_ACCEPTED_PARTICIPANT` / 409 `ERR_RESULT_APPROVED`                                                                                                                                                                                                      |
| `POST /api/v1/evaluasi/{pendaftaran_id}/pengesahan`                                 | Pengurus inti                                   | REQ-D02, G2 Gambar 6.3/6.7: sahkan **satu peserta**; status dihitung ulang dari data terbaru. 200 `{ pendaftaran_id, status_kelulusan, tampil, boleh_diberi_surat, disahkan_pada }` / 409 `ERR_ALREADY_APPROVED` / 409 `ERR_NOT_ACCEPTED_PARTICIPANT` / 422 `ERR_EVALUATION_INCOMPLETE` (presensi 10 sesi atau nilai belum lengkap). Tidak menerbitkan surat                          |
| `POST /api/v1/surat`                                                                | Pengurus inti                                   | REQ-D06, G2 Gambar 6.7 "opt LULUS": `{ "pendaftaran_id": 12 }`; 201 `{ surat_id, nomor_registrasi, tanggal_terbit, total_jp }` / 400 / 404 / 409 `ERR_LETTER_NOT_AVAILABLE` (belum LULUS sah) / 409 `ERR_LETTER_ALREADY_ISSUED` / 409 `ERR_SESSIONS_INCOMPLETE`                                                                                                                       |
| `POST /api/v1/surat/{surat_id}/pembatalan`                                          | Pengurus inti                                   | G2 Gambar 6.1 `SuratHasil.batalkan(pengurus, alasan)`: `{ "alasan": "…" }` wajib (≤ 255, tanpa NIK). TERBIT → DIBATALKAN, final. 200 `{ surat_id, pendaftaran_id, nomor_registrasi, status_surat }` / 400 `ERR_VALIDATION` / 404 / 409 `ERR_LETTER_REVOKED` (sudah dibatalkan) / 422 `ERR_REASON_MANDATORY`                                                                           |
| `GET /api/v1/surat/{surat_id}/pdf`                                                  | Pemuda pemilik (unduhan), Pengurus inti (lihat) | G2 Gambar 6.3. Surat orang lain atau tidak ada → 403 untuk Pemuda; 404 untuk Pengurus; Selektor/Instruktur 403; tanpa login 401; dibatalkan 409 `ERR_LETTER_REVOKED`                                                                                                                                                                                                                  |
| `POST /api/v1/pendaftaran/{id}/pengunduran-diri`                                    | Pemuda pemilik                                  | REQ-F08 (UC-10, G2 Gambar 6.10): `{ "alasan": "…" }` opsional (≤ 255, tanpa NIK). Dari DIAJUKAN/DISETUJUI → MENGUNDURKAN_DIRI; slot tidak diisi otomatis. 200 / 400 / 401 / 403 `ERR_FORBIDDEN_OWNER` / 409 `ERR_INVALID_TRANSITION` (sudah ditolak/mundur, atau kelas SELESAI) / 409 `ERR_RESULT_APPROVED` (hasil sudah disahkan). Audit `UNDURKAN_DIRI` aktor PESERTA               |
| `POST /api/v1/kelas`                                                                | Pengurus inti                                   | REQ-F11: kelas baru berstatus DRAF + sesi yang sudah diisi (boleh < 10). `{ nama_kelas, jenis_keterampilan, tanggal_mulai, tanggal_selesai, kuota_maks, instruktur_id, sesi: [{ nomor_sesi, tanggal, jam_mulai, jam_selesai, durasi_jp, topik? }] }` (jam dinding zona desa); 201 / 400 `ERR_VALIDATION` (`fields` per kolom, termasuk `sesi.{n}.{kolom}`) / 403 `ERR_FORBIDDEN_ROLE` |
| `PUT /api/v1/kelas/{id}`                                                            | Pengurus inti                                   | ganti seluruh isian kelas + jadwal; jawaban memuat `perubahan` (jumlah baris audit). 200 / 400 `ERR_VALIDATION` / 404 / 409 `ERR_CLASS_LOCKED` (BERJALAN/SELESAI, atau kuota diubah setelah DIBUKA) / 422 `ERR_SESSIONS_INCOMPLETE` (kelas sudah dibuka tapi < 10 sesi)                                                                                                               |
| `POST /api/v1/kelas/{id}/buka`, `/mulai`, `/selesaikan`                             | Pengurus inti                                   | operasi state machine KelasPelatihan G2; isi `{}`. 200 `{ status_sebelum, status_kelas, ditolak_otomatis }` / 404 / 409 `ERR_INVALID_TRANSITION` / 409 `ERR_TOO_EARLY` (mulai sebelum `tanggal_mulai`, selesaikan sebelum sesi ke-10 berakhir) / 422 `ERR_SESSIONS_INCOMPLETE` (buka sebelum 10 sesi)                                                                                 |
| `PATCH /api/v1/seleksi/{id}`                                                        | Selektor                                        | G1 5.5 API 2; `{ "keputusan": "SETUJUI" }` atau `{ "keputusan": "TOLAK", "alasan_penolakan": "…" }`; 200 / 403 `ERR_FORBIDDEN_ROLE` / 404 / 409 `ERR_QUOTA_FULL` / 409 `ERR_ALREADY_DECIDED` / 409 `ERR_CLASS_NOT_OPEN` / 422 `ERR_REASON_MANDATORY`                                                                                                                                  |

## Halaman publik

| Halaman               | Catatan                                                                                                                                                                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/`                   | **beranda tamu** (16 Des 2026): perkenalan program, cara ikut (4 langkah), maks 3 kelas DIBUKA dengan **Daftar sekarang** + tautan ke `/kelas`, profil penyelenggara (REQ-F09), tautan Cek status dan Masuk staf. Staf → halaman awal perannya; Pemuda yang sudah masuk → `/pemuda/status` |
| `/kelas`              | daftar kelas (UC-01 "Lihat daftar kelas", matriks G1 5.3): kartu kelas DIBUKA lalu KUOTA_PENUH, chip saring jenis keterampilan, tombol **Daftar sekarang**                                                                                                                                 |
| `/pendaftaran?kelas=` | formulir pendaftaran (tidak berubah); `?kelas=` memilih kelas itu bila DIBUKA, selain itu kelas DIBUKA pertama                                                                                                                                                                             |
| `/pemuda/masuk`       | cek status dengan kode peserta + PIN                                                                                                                                                                                                                                                       |

## Halaman staf

| Halaman                                        | Akses                                          | Catatan                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/staf/masuk`                                  | publik                                         | login staf; `?ke=` hanya menerima jalur di situs ini                                                                                                                                                                                                                                                                                                                 |
| `POST /keluar`                                 | staf                                           | hapus sesi lalu kembali ke `/staf/masuk`                                                                                                                                                                                                                                                                                                                             |
| `/selektor/antrean?kelas=`                     | Selektor; Pengurus inti hanya lihat            | kuota terisi, antrean, Setujui/Tolak (dialog), galat 409 dari server                                                                                                                                                                                                                                                                                                 |
| `/selektor/antrean/{id}`                       | Selektor; Pengurus inti hanya lihat            | **NIK utuh hanya untuk Selektor** (REQ-N01), tiap pembukaan dicatat `LIHAT_NIK` di audit; Pengurus melihat NIK samaran                                                                                                                                                                                                                                               |
| `/selektor/peserta?q=`                         | Selektor                                       | cari peserta (nama ≥ 3 huruf, kode peserta, atau NIK 16 angka). NIK dikirim lewat formulir POST dan dicocokkan via HMAC, tidak masuk URL atau log                                                                                                                                                                                                                    |
| `/selektor/peserta/{id}`                       | Selektor                                       | profil untuk dicocokkan dengan KTP (nama, tanggal lahir, NIK samaran), riwayat pendaftaran, tombol **Ganti PIN**                                                                                                                                                                                                                                                     |
| `/pengurus/kelas?status=`                      | Pengurus inti                                  | REQ-F11: semua kelas (filter status), jumlah sesi dan peserta, tombol **Buat kelas**                                                                                                                                                                                                                                                                                 |
| `/pengurus/kelas/baru`, `/pengurus/kelas/{id}` | Pengurus inti                                  | formulir data kelas + jadwal 10 sesi; kartu **Status kelas** dengan satu tombol langkah berikutnya (Buka pendaftaran / Mulai kelas / Selesaikan kelas) dan alasan bila belum bisa; kelas BERJALAN/SELESAI hanya baca; peringatan REQ-F10 bila peserta diterima < 20 saat DIBUKA/KUOTA_PENUH (juga di kartu kuota antrean seleksi; hanya peringatan, tidak memblokir) |
| `/pengurus/kelulusan?kelas=`                   | Pengurus inti; Instruktur hanya lihat kelasnya | rekap per peserta; tombol **Sahkan** per peserta (nonaktif + alasan bila data belum lengkap) dan **Terbitkan surat** untuk LULUS yang sudah sah                                                                                                                                                                                                                      |
| `/pengurus/surat?kelas=`                       | Pengurus inti                                  | daftar peserta LULUS sah: yang belum punya surat → **Terbitkan surat**; yang sudah → nomor, tanggal, total JP, **Lihat PDF**                                                                                                                                                                                                                                         |
| `/pengurus/laporan?kelas=`                     | Pengurus inti                                  | REQ-F07 (UC-09, P-4): per kelas pendaftar, disetujui, ditolak, mengundurkan diri, rata-rata kehadiran, lulus, tidak lulus, belum disahkan. **Tanpa NIK**                                                                                                                                                                                                             |
| `/pengurus/audit?jenis=&dari=&sampai=`         | Pengurus inti                                  | jejak audit, hanya baca (REQ-D05)                                                                                                                                                                                                                                                                                                                                    |
| `/instruktur/presensi?kelas=&sesi=`            | Instruktur (kelas BERJALAN yang diampu)        | peserta DISETUJUI (nama saja), 10 sesi; tersimpan di HP (IndexedDB) lalu dikirim saat ada sinyal                                                                                                                                                                                                                                                                     |

Belum login → dialihkan ke `/staf/masuk?ke=…`; peran lain → 403.

## Pemuda (REQ-F06) dan surat (REQ-D06)

| Halaman                          | Catatan                                                                                                                                                                                                                                                                                                          |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/pemuda/masuk`                  | kode peserta (boleh huruf kecil / tanpa `DM-`) + PIN 6 angka; dikunci 5× salah / 15 menit per kode                                                                                                                                                                                                               |
| `/pemuda/status`                 | "Status saya": semua pendaftaran milik sendiri, kehadiran 10 sesi, nilai, hasil (Lulus/Tidak lulus hanya setelah disahkan; sebelumnya "Menunggu pengesahan"), kartu surat ("Surat belum diterbitkan" sampai Pengurus inti menerbitkannya), tombol **Mengundurkan diri** (REQ-F08, dialog dengan alasan opsional) |
| `/pemuda/surat/{pendaftaran_id}` | PDF; hanya pemilik (lainnya 403); belum LULUS sah → 409 `ERR_LETTER_NOT_AVAILABLE`; LULUS sah tetapi belum diterbitkan → 409 `ERR_LETTER_NOT_ISSUED`                                                                                                                                                             |
| `POST /keluar`                   | sesi Pemuda berakhir, kembali ke `/pemuda/masuk`                                                                                                                                                                                                                                                                 |

Sesi Pemuda (`pesertaId`) terpisah dari sesi staf (`penggunaId`) di cookie yang sama; login salah satunya mengganti ID sesi.

**Surat** (`services/surat.js`, `lib/surat-pdf.js`, pustaka `pdfkit`, font standar PDF, tanpa peramban headless; ±3 kB per PDF):
terbit saat Pengurus inti menekan **Terbitkan surat** (G2 Gambar 6.7) untuk peserta yang hasilnya sudah disahkan LULUS (tanggal terbit = tanggal penerbitan).
Nomor `SKHP/DM/<tahun>/<urut 4 digit>` urut per tahun (baris surat tahun itu dikunci, UNIQUE sebagai pengaman terakhir).
`total_jp` = jumlah `durasi_jp` 10 sesi. Audit: aktor `STAF` (Pengurus inti), entitas `SURAT_HASIL`, aksi `TERBITKAN_SURAT`, nilai sesudah `TERBIT`, alasan = nomor + total JP.
Berkas ditulis ke `SURAT_DIR` (bawaan `storage/surat/`, di luar `public/`, tidak masuk git) sesudah commit; bila berkas hilang,
dibuat ulang dari basis data saat diunduh (nomor sama; membuka tidak pernah menerbitkan surat baru).
**Pembatalan** (G2 Gambar 6.1 `SuratHasil.batalkan(pengurus, alasan)`): tombol **Batalkan surat** di `/pengurus/surat`, alasan wajib.
Status menjadi `DIBATALKAN` dan PDF tidak bisa dibuka lagi; baris surat, nomor, dan berkas tetap disimpan. Hasil LULUS tidak berubah.
Final: satu pendaftaran paling banyak satu surat (E-08 UNIQUE), jadi tidak ada penerbitan ulang. Audit: `BATALKAN_SURAT`, `TERBIT` → `DIBATALKAN`, beserta alasan.
Nama dokumen "Surat Keterangan Hasil Pelatihan DayaMuda"; kata "sertifikat" hanya muncul di kalimat wajib
"Dokumen internal Karang Taruna, bukan sertifikat kompetensi." Isi: nama, dusun/RW, kelas, periode, total JP (dengan rincian per sesi),
kehadiran, nilai, tanggal pengesahan, nama pengesah. **Tanpa NIK, tanggal lahir, dan kode peserta.**

### Usulan kasus uji REQ-D06 (G1 Bab 9 belum punya)

| ID     | Skenario                                                                                                                                                                         | Hasil yang diharapkan                                                                                                                                                                                                                                                                          |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TC-006 | Kelas 10 sesi dengan JP 3,4,4,4,4,4,4,4,4,5; peserta 9 HADIR + nilai 88,50 dan peserta 8 HADIR + 74,90; Pengurus inti mengesahkan lalu menerbitkan surat; Pemuda mengunduh surat | Hanya peserta LULUS sah bisa diterbitkan (yang lain 409); sebelum diterbitkan 409 `ERR_LETTER_NOT_ISSUED`; nomor `SKHP/DM/2027/0001`, `…/0002` unik; total 40 JP; PDF memuat kalimat penafian dan kata "sertifikat" hanya di kalimat itu; Pemuda lain → 403; audit `TERBITKAN_SURAT` tanpa NIK |

Diuji di `test/pemuda.test.js` (integrasi) dan `test/pemuda-unit.test.js`. Mengundurkan diri, peringatan < 20, laporan, dan rute masuk G2 (alias lama 404)
diuji di `test/g2-fitur.test.js`.

## Keputusan sementara (di luar G1)

- **Dihapus 16 Des 2026 karena tidak ada di G1/G2**: deskripsi kelas dan halaman silabus `/kelas/{id}` (kolom dihapus lagi lewat
  `004_hapus_deskripsi_kelas.sql`; topik sesi tetap di `sesi_pelatihan.keterangan`, E-04 G1), syarat presensi lengkap untuk
  **Selesaikan kelas** (`ERR_ATTENDANCE_INCOMPLETE`; syaratnya kembali hanya "sesi ke-10 sudah lewat", G2 Gambar 6.9), dan saran alasan
  tolak "Pendaftar membatalkan sendiri" (kini ada alur mengundurkan diri REQ-F08). Pengesahan per kelas dengan `versi_rekap`
  (`POST /api/v1/kelas/{id}/pengesahan`, `ERR_NOT_EVALUABLE`, `ERR_DATA_CHANGED`) dan surat yang terbit otomatis saat pengesahan
  diganti alur G2: pengesahan per pendaftaran lalu tombol **Terbitkan surat**. Daftar kelas `/kelas` tetap (UC-01, matriks G1 5.3).

- **Lupa PIN: Pemuda mengetik PIN baru sendiri di perangkat Selektor** (disetujui Deveror, 11 Des 2026). G1 REQ-F06 menulis
  "Selektor membuat PIN sementara; tercatat di audit". Diganti dengan alur yang lebih sederhana: Pemuda datang ke Selektor,
  Selektor membuka `/selektor/peserta` → profil peserta (dicocokkan dengan KTP) → **Ganti PIN**, lalu Pemuda sendiri mengetik PIN baru
  di dua kolom "PIN baru" dan "Ulangi PIN baru" (tidak cocok → ditolak). PIN itu **langsung menjadi PIN tetap** (Argon2id),
  **tanpa PIN sementara dan tanpa wajib ganti**, jadi Selektor tidak pernah tahu PIN siapa pun (sejalan dengan G1 pendaftaran:
  "PIN diketik sendiri oleh pemuda"). Dalam satu transaksi: hash PIN diganti, sesi Pemuda yang masih terbuka diakhiri, dan audit
  `GANTI_PIN` ditulis (aktor `STAF` + `pengguna_id` Selektor, entitas `PESERTA` + `peserta_id`, **tanpa PIN**). Kunci login
  5× salah / 15 menit untuk kode itu ikut dibuka. Aturan PIN sama dengan pendaftaran (6 angka, bukan angka sama/berurutan).
  Halaman masuk Pemuda menampilkan "Lupa PIN? Temui Selektor"; tombol "Reset PIN" Selektor yang dulu belum mengarah ke mana pun
  kini menjadi "Ganti PIN" di bottom navigation dan navigation rail. Berkas: `services/pin.js`, `public/js/pages/ganti-pin.js`,
  `views/pages/peserta-*.ejs`. Uji: `test/pin.test.js`. Bila tim kembali ke PIN sementara sesuai G1, perlu kolom penanda
  "wajib ganti" di tabel `peserta` dan layar ganti PIN untuk Pemuda.

- **Presensi terkunci setelah pengesahan** (disetujui Deveror, 10 Des 2026; sejak 16 Des per peserta karena pengesahan per pendaftaran).
  Begitu hasil seorang peserta disahkan, `batch-sync` menolak perubahan presensi **peserta itu** per item dengan kode `PRESENSI_TERKUNCI` (jawaban 200 + `presensi_terkunci: true`),
  bukan 409 untuk seluruh paket: HP Instruktur membuang antrean yang tidak mungkin diterima, jadi tidak mengirim ulang terus-menerus.
  Kiriman ulang yang isinya sama tetap dihitung `duplikat_dilewati`. Baris peserta yang sudah sah tampil sebagai teks; bila semua sudah sah,
  halaman presensi menampilkan pita "Presensi terkunci" (siapa dan kapan disahkan) dan tombol Simpan disembunyikan. G1 hanya mengunci nilai (REQ-F04); bila tim memutuskan lain,
  ubah `TOLAK.PRESENSI_TERKUNCI` di `services/presensi.js`.

## Keputusan penilaian (G1 ambigu)

- **Nama Selektor tidak ditampilkan ke Pemuda**: "Diputuskan oleh Selektor" atau "Sistem" (tolak otomatis). G1 hanya meminta status + alasan.
- **Nilai tampil ke Pemuda sebelum disahkan** (matriks G1 5.3: UC-06 Lihat milik sendiri), tetapi status Lulus/Tidak lulus baru tampil setelah sah.
- **Surat tanpa kode peserta dan tanggal lahir**: kode peserta adalah separuh data login; tanggal lahir tidak perlu untuk keterangan internal.
- **Unduhan surat tidak diaudit**, hanya penerbitannya (REQ-D05 menyebut "surat"; dibaca sebagai penerbitan).
- **Pengurus inti bisa melihat PDF surat** (matriks G1 5.3 UC-08 "Lihat"); staf lain tidak.
- **Laporan ringkas tampil di layar** (G1 REQ-F07 tidak menyebut format berkas); rata-rata kehadiran = HADIR ÷ (peserta diterima × 10 sesi),
  lulus/tidak lulus hanya dari hasil yang sudah disahkan.

- **Kelola kelas (REQ-F11) mengikuti state machine KelasPelatihan G2** (dibangun 16 Des 2026). Hal yang tidak diatur G1/G2 dan
  diputuskan sendiri, perlu dibahas dengan tim:
  - Data kelas dan jadwal boleh diubah saat DRAF, DIBUKA, dan KUOTA_PENUH; terkunci saat BERJALAN/SELESAI (presensi dan nilai menempel
    pada sesi). Setelah DIBUKA, **kuota terkunci** (kuota dijaga PenjagaKuota saat seleksi; menaikkan/menurunkan kuota di tengah jalan
    perlu aturan baru untuk KUOTA_PENUH) dan jadwal harus tetap 10 sesi. Sesi hanya bisa dihapus saat DRAF.
  - Sesi harus berada di antara tanggal mulai dan selesai kelas, dan berurutan (sesi berikutnya mulai setelah sesi sebelumnya selesai).
  - `mulai()` syaratnya hari ini (zona desa) ≥ `tanggal_mulai`; `selesaikan()` syaratnya waktu selesai sesi ke-10 sudah lewat (G2 Gambar 6.9). Catatan untuk tim: presensi hanya diterima saat BERJALAN, jadi presensi yang belum lengkap sebaiknya diisi sebelum kelas diselesaikan.
  - Tolak otomatis saat kelas mulai memakai aksi audit yang sama dengan kuota penuh (`TOLAK_OTOMATIS`, aktor SISTEM, `diputuskan_oleh` NULL)
    dengan alasan "Pendaftaran ditutup karena kelas sudah dimulai". Label aksi di halaman audit diubah dari "Menolak otomatis (kuota penuh)"
    menjadi "Menolak otomatis"; penyebabnya tampil di baris Alasan.
  - Kode galat baru (G1/G2 tidak menyebutkan): `ERR_CLASS_LOCKED`, `ERR_INVALID_TRANSITION`, `ERR_SESSIONS_INCOMPLETE`, `ERR_TOO_EARLY`.
    Untuk surat: `ERR_LETTER_NOT_ISSUED`, `ERR_LETTER_ALREADY_ISSUED` (409).
    Rute dan kode galat lama tidak diubah.
  - Audit: `BUAT_KELAS`, satu baris `UBAH_KELAS` per kolom yang berubah ("Kuota: 25" → "Kuota: 20"), satu baris `ATUR_SESI`/`HAPUS_SESI`
    per sesi, dan `BUKA_KELAS`/`MULAI_KELAS`/`SELESAIKAN_KELAS`, semuanya entitas KELAS.
    Berkas: `services/kelola-kelas.js`, `views/pages/kelola-kelas*.ejs`, `public/js/pages/kelola-kelas.js`. Uji: `test/kelola-kelas.test.js`.

## Nama di jejak audit

Entitas dan aksi mengikuti panggilan `catat()` di G2 Gambar 6.5–6.7: `EVALUASI_PRAKTIK`, `SURAT_HASIL`, dan aksi `KOREKSI`. Sampai 22 Des 2026
aplikasi menulis `EVALUASI`, `SURAT`, dan `KOREKSI_PRESENSI`. Baris lama tidak diubah karena audit hanya boleh ditambah (REQ-D05);
halaman Jejak audit membaca kedua nama. Query langsung ke `audit_log` perlu menyebut keduanya, misalnya `entitas IN ('SURAT_HASIL', 'SURAT')`.

## Celah yang diketahui

- Penghitung login gagal (staf dan Pemuda) disimpan di memori proses (`lib/batas-masuk.js`): hilang saat server dimulai ulang.
- PDF memakai font standar (WinAnsi): nama dengan huruf di luar Latin tidak tercetak benar.
- PDF yang sudah telanjur diunduh sebelum suratnya dibatalkan tidak bisa ditarik; keabsahan nomornya ditanyakan ke Pengurus inti.

### Mencoba alur lengkap (kelas Roasting Kopi Lokal)

`npm run db:isi` mencetak kode peserta kelas _Roasting Kopi Lokal_ (`DM-RSTK22` … `DM-RSTK33`, PIN semua `604281`).

1. Masuk `instruktur` → `/instruktur/nilai`: isi nilai Hesti Wulandari. `/instruktur/presensi` sesi 10: isi presensi Irfan Hakim.
2. Masuk `pengurus` → `/pengurus/kelulusan` → Sahkan tiap peserta → **Terbitkan surat** untuk yang lulus (atau dari `/pengurus/surat`).
3. `/instruktur/presensi` kelas Roasting sekarang menampilkan "Presensi terkunci".
4. `/pemuda/masuk` dengan `DM-RSTK25` (Dian Puspita, lulus) → Status saya → Unduh PDF. `DM-RSTK22` (Agus Salim, 74,90) melihat "Tidak lulus" tanpa surat.

## Presensi offline (REQ-F03, REQ-N02)

Island kecil, tanpa kerangka besar: `public/js/pages/presensi.js` (modul ES + Alpine store) memakai `idb` (`/vendor/idb.js`) dan Service Worker `/sw.js`.
Presensi disimpan dulu di IndexedDB (`antrean`, berisi `sync_key` unik per peserta per sesi; tanpa NIK), lalu dikirim satu paket per sesi
ke `POST /api/v1/presensi/batch-sync` saat event `online`, tombol Sinkronkan, atau cek tiap 10 detik. Data di HP dihapus hanya setelah server menjawab sukses.
Server (`services/presensi.js`) mengunci baris kelas per paket, melewati `sync_key` yang sudah ada, menolak per item
(`BUKAN_PESERTA_KELAS`, `STATUS_TIDAK_VALID`, …), dan memperlakukan perubahan status pada pasangan pendaftaran–sesi yang sudah ada sebagai
koreksi: wajib `alasan_koreksi`, tercatat di audit (entitas `PRESENSI`, aksi `KOREKSI`). Galat: 400 `ERR_INVALID_BATCH_PAYLOAD`, 403 `ERR_NOT_CLASS_INSTRUCTOR`,
409 `ERR_CLASS_NOT_RUNNING`, 409 `ERR_SESSION_NOT_STARTED`. Di mode pengembangan ada tombol "Sinyal" di halaman untuk meniru offline.
`npm run db:isi` membuat kelas _Barista Kopi Lokal_ (BERJALAN, 24 peserta, sesi 1–5 terisi) agar presensi bisa dicoba. Uji: `test/presensi.test.js` (TC-003).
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

- Token warna: `npm run tokens` membangkitkan `theme/m3-colors.json` dari seed `#6750A4` (ungu baseline M3, sesuai desain Pen.dev; + success/warning yang dikalemkan).
- Komponen (partial EJS): `views/partials/`. Katalog `/komponen` sudah dihapus (12 Des 2026).
- Beranda `/` (16 Des 2026): halaman perkenalan untuk tamu (`views/pages/beranda.ejs`), tanpa gambar, testimoni, atau
  galeri. Kartu kelas dipakai bersama `/kelas` lewat `views/partials/kelas-card.ejs`. Staf ke halaman awal perannya,
  Pemuda yang sudah masuk ke `/pemuda/status`.
- Profil penyelenggara (REQ-F09) ada di `config/desa.js`: nama desa, kode kecamatan, dusun/RW, nama Karang Taruna,
  alamat, kontak (WhatsApp, email), VIN (boleh kosong). **Satu pemasangan = satu desa**; tidak ada pilihan desa dan
  tidak ada menu pengaturan di aplikasi. Yang mengubah berkas ini adalah orang yang memasang server; jalankan ulang
  server sesudahnya. Dipakai di beranda, `/kelas`, persetujuan data di formulir, dan kop Surat Keterangan Hasil Pelatihan.
- Label status Bahasa Indonesia: `lib/labels.js` (kode enum tidak tampil ke pengguna).
- **Halaman galat (12 Des 2026):** `views/pages/galat.ejs` + `lib/halaman-galat.js` (`tampilGalat(req, res, status, ubah)`)
  menggantikan `terlarang.ejs` dan semua jawaban teks polos di halaman. Angka kode (display large) di wadah tonal 28 px
  dengan ikon (`search_off` 404, `lock` 403 berwarna error, `schedule` 409, `error` 500).
  - 404: semua alamat halaman yang tidak dikenal (termasuk alamat lama `/komponen`, berkas statis yang tidak ada, POST
    ke alamat asing), juga kelas, pendaftaran, dan peserta yang tidak ada. Alamat `/api/...` tetap JSON `ERR_NOT_FOUND`.
  - 403 "Anda tidak punya akses": peran salah di halaman staf (`halamanPeran`) dan surat Pemuda milik orang lain.
    Surat nomor yang tidak ada dijawab 403 dengan halaman yang sama persis, jadi tidak membocorkan apakah data ada.
  - 500 dan galat lain di halaman: teks umum, tanpa jejak galat atau path server (jejak hanya di log server).
  - Tombol kembali: tamu ke `/kelas`, Pemuda ke `/pemuda/status`, Selektor/Pengurus inti ke `/selektor/antrean`,
    Instruktur ke `/instruktur/presensi`. Staf dan Pemuda tetap mendapat rail/drawer perannya; tamu tampilan polos.
  - Tes: `test/galat.test.js`.
- Pendaftaran adalah satu formulir nyata (12 Des 2026): strip chip "Prototipe · keadaan contoh" dan `?contoh=` sudah
  dihapus. Galat NIK, usia, persetujuan, dan peringatan wilayah muncul dari pemeriksaan di browser; sudah terdaftar,
  batas pengajuan, dan tanda terima dari jawaban `POST /api/v1/pendaftaran`. Di layar ≥ 1000 px: formulir + kolom
  ringkasan kelas di kanan.
- **Halaman masuk (penyimpangan terarah dari M3, 11 Des 2026):** `/staf/masuk` dan `/pemuda/masuk` memakai tata letak
  ala halaman login akun yang umum, atas permintaan Deveror: tanpa top app bar, kartu datar bergaris di tengah layar
  (tanpa kartu dan latar putih di < 600 px), merek DayaMuda dan judul di tengah, tautan teks ("Lupa sandi?",
  "Lupa PIN? Temui Selektor"), tombol teks pendaftaran di kiri dan tombol utama di kanan, footer kecil di bawah kartu.
  Warna, tipografi, kolom outlined berlabel mengambang, dan tombol tetap token M3 DayaMuda (ungu `#6750A4`);
  tidak ada logo, nama, atau warna merek lain. Kelas `.auth-*` di `src/css/app.css`. Perilaku login (G1) tidak berubah.
  Dialog Ganti PIN di profil peserta sudah memakai kolom outlined yang sama dan dibiarkan dalam pola dialog M3.

## Sebelum demo

Keputusan Deveror (11 Des 2026): halaman peta pengembangan dibiarkan dulu, lalu dihapus sebelum demo.
Diubah 12 Des 2026: Deveror memutuskan halaman peta dihapus lebih awal, sekarang, supaya aplikasi terasa utuh.

- [x] Hapus halaman "Prototipe DayaMuda" (`/`) dan katalog `/komponen`; beranda dialihkan ke `/pendaftaran` (12 Des 2026).
- [x] Hapus strip "Prototipe · keadaan contoh" di Pendaftaran (12 Des 2026, keputusan Deveror; halaman jadi satu formulir nyata).
- [ ] Hapus strip "Uji offline (pengembangan)" di Presensi.
- [ ] Muat ulang paksa (Ctrl+Shift+R) di perangkat demo agar CSS dan Service Worker terbaru yang dipakai.
- [ ] Uji di HP lewat HTTPS (tunnel): Service Worker presensi offline butuh HTTPS di luar `localhost`.
