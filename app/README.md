# DayaMuda · aplikasi web

Express 5 + EJS + Tailwind (token Material Design 3) + Alpine.js + MariaDB. API JSON dengan cookie sesi (tanpa Bearer).
Slice yang sudah tersambung ke basis data: **pendaftaran** (`/pendaftaran`, `POST /api/v1/pendaftaran`),
**login staf** (`/masuk`, `/keluar`) dan **antrean seleksi** (`/selektor/antrean`, `PATCH /api/v1/seleksi/{id}`).
**presensi Instruktur offline-first** (`/instruktur/presensi`, `POST /api/v1/presensi/batch-sync`), **nilai dan kelulusan**
(`/instruktur/nilai`, `/pengurus/kelulusan`), **akses Pemuda** (`/pemuda/masuk`, `/pemuda/status`) dan
**Surat Keterangan Hasil Pelatihan PDF** (`/pemuda/surat/{pendaftaran_id}`), dan **lupa PIN** (`/selektor/peserta`, `PUT /api/v1/peserta/{id}/pin`).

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

| Perintah | Yang terjadi |
|---|---|
| `npm run dev` | build CSS sekali, lalu Tailwind `--watch` + server `node --watch` (CSS dan kode server otomatis diperbarui) |
| `npm start` | `prestart` membangun CSS dulu, lalu menjalankan server |
| `npm run build:css` | build CSS saja (mis. sesudah `git pull` saat server sudah jalan) |

CSS dan JS dimuat dengan sidik versi (`/css/app.css?v=…`, `lib/aset.js`), jadi browser dan Service Worker
presensi (`public/js/sw.js`) langsung memakai berkas terbaru tanpa hapus cache. Bila tampilan tetap terlihat
"polos" (tanpa gaya) setelah memperbarui kode lama, muat ulang halaman sekali (Ctrl+Shift+R).

Sandi semua akun staf contoh (`pengurus`, `selektor`, `selektor2`, `instruktur`, `instruktur2`) ada di `SEED_STAFF_PASSWORD` dalam `.env`.
`npm run db:ulang` mengosongkan dan membuat ulang database pengembangan (lalu jalankan `db:isi`).

## Struktur

| Folder | Isi |
|---|---|
| `config/` | Konfigurasi dari `.env`; profil desa (`desa.js`, pengaturan server REQ-F09) |
| `db/migrations/` | SQL skema (`001_skema.sql`), trigger audit append-only (`002_…`), kolom `deskripsi` kelas (`003_…`, di luar G1) |
| `db/` | `pool.js` (koneksi), `migrasi.js`, `siapkan.js` (SQL akun), `isi.js` (data contoh) |
| `lib/` | `aturan.js` (REQ-D03 usia, REQ-D04 NIK), `keamanan.js` (Argon2id, AES-256-GCM, HMAC), `waktu.js` |
| `middleware/` | sesi cookie (disimpan di tabel `sesi_login`), peran (`wajibPeran`), penanganan galat |
| `services/` | logika bisnis (`pendaftaran.js`, `kelas.js`, `seleksi.js`, `presensi.js`, `evaluasi.js`, `pemuda.js`, `surat.js`) |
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
| `POST /api/v1/auth/pemuda/masuk` | publik | REQ-F06: `{ "kode_peserta": "DM-7K3Q9P", "pin": "604281" }`; 200 / 400 `ERR_VALIDATION` / 401 `ERR_INVALID_CREDENTIALS` / 429 `ERR_LOGIN_LOCKED` (5× PIN salah / 15 menit per kode) |
| `GET /api/v1/pemuda/saya` | Pemuda | semua pendaftaran milik sendiri: status, alasan tolak, presensi 10 sesi, nilai, hasil, surat. Tanpa NIK / tanggal lahir |
| `GET /api/v1/pemuda/pendaftaran/{id}` | Pemuda | satu pendaftaran; milik orang lain **atau tidak ada** → 403 `ERR_FORBIDDEN_OWNER` (jawaban sama, cegah IDOR) |
| `PUT /api/v1/peserta/{id}/pin` | Selektor | lupa PIN (keputusan sementara di luar G1, lihat di bawah): `{ "pin_baru": "583920", "ulangi_pin": "583920" }`; 200 (kunci login dibuka) / 400 `ERR_VALIDATION` (`pin_baru`: bukan 6 angka / terlalu mudah) / 400 `ERR_PIN_CONFIRMATION_MISMATCH` (`ulangi_pin`) / 403 `ERR_FORBIDDEN_ROLE` / 404 `ERR_NOT_FOUND` |
| `GET /api/v1/seleksi?kelas_id=` | Selektor, Pengurus inti | antrean DIAJUKAN urut `created_at` naik; NIK hanya samaran |
| `POST /api/v1/kelas/{id}/pengesahan` | Pengurus inti | REQ-D02; `{ "versi_rekap": "…" }`; jawaban memuat `surat_terbit` (REQ-D06) |
| `POST /api/v1/kelas` | Pengurus inti | REQ-F11: kelas baru berstatus DRAF + sesi yang sudah diisi (boleh < 10). `{ nama_kelas, jenis_keterampilan, deskripsi?, tanggal_mulai, tanggal_selesai, kuota_maks, instruktur_id, sesi: [{ nomor_sesi, tanggal, jam_mulai, jam_selesai, durasi_jp, topik? }] }` (jam dinding zona desa); 201 / 400 `ERR_VALIDATION` (`fields` per kolom, termasuk `sesi.{n}.{kolom}`) / 403 `ERR_FORBIDDEN_ROLE` |
| `PUT /api/v1/kelas/{id}` | Pengurus inti | ganti seluruh isian kelas + jadwal; jawaban memuat `perubahan` (jumlah baris audit). 200 / 400 `ERR_VALIDATION` / 404 / 409 `ERR_CLASS_LOCKED` (BERJALAN/SELESAI, atau kuota diubah setelah DIBUKA) / 422 `ERR_SESSIONS_INCOMPLETE` (kelas sudah dibuka tapi < 10 sesi) |
| `POST /api/v1/kelas/{id}/buka`, `/mulai`, `/selesaikan` | Pengurus inti | operasi state machine KelasPelatihan G2; isi `{}`. 200 `{ status_sebelum, status_kelas, ditolak_otomatis }` / 404 / 409 `ERR_INVALID_TRANSITION` / 409 `ERR_TOO_EARLY` (mulai sebelum `tanggal_mulai`, selesaikan sebelum sesi ke-10 berakhir) / 422 `ERR_SESSIONS_INCOMPLETE` (buka sebelum 10 sesi) / 422 `ERR_ATTENDANCE_INCOMPLETE` (selesaikan saat presensi 10 sesi belum lengkap untuk semua peserta diterima) |
| `PATCH /api/v1/seleksi/{id}` | Selektor | G1 5.5 API 2; `{ "keputusan": "SETUJUI" }` atau `{ "keputusan": "TOLAK", "alasan_penolakan": "…" }`; 200 / 403 `ERR_FORBIDDEN_ROLE` / 404 / 409 `ERR_QUOTA_FULL` / 409 `ERR_ALREADY_DECIDED` / 409 `ERR_CLASS_NOT_OPEN` / 422 `ERR_REASON_MANDATORY` |

## Halaman publik

| Halaman | Catatan |
|---|---|
| `/` | tamu → `/kelas`; staf → halaman awal perannya; Pemuda yang sudah masuk → `/pemuda/status` |
| `/kelas` | dashboard pilih kelas (di luar G1): kartu kelas DIBUKA lalu KUOTA_PENUH, chip saring jenis keterampilan, tombol **Daftar sekarang** dan **Lihat silabus** |
| `/kelas/{id}` | silabus: deskripsi, jadwal rutin, instruktur, sisa kuota, topik 10 sesi; kelas DRAF/BERJALAN/SELESAI/tidak ada → 404 |
| `/pendaftaran?kelas=` | formulir pendaftaran (tidak berubah); `?kelas=` memilih kelas itu bila DIBUKA, selain itu kelas DIBUKA pertama |
| `/pemuda/masuk` | cek status dengan kode peserta + PIN |

## Halaman staf

| Halaman | Akses | Catatan |
|---|---|---|
| `/masuk` | publik | login staf; `?ke=` hanya menerima jalur di situs ini |
| `POST /keluar` | staf | hapus sesi lalu kembali ke `/masuk` |
| `/selektor/antrean?kelas=` | Selektor; Pengurus inti hanya lihat | kuota terisi, antrean, Setujui/Tolak (dialog), galat 409 dari server |
| `/selektor/antrean/{id}` | Selektor; Pengurus inti hanya lihat | **NIK utuh hanya untuk Selektor** (REQ-N01), tiap pembukaan dicatat `LIHAT_NIK` di audit; Pengurus melihat NIK samaran |
| `/selektor/peserta?q=` | Selektor | cari peserta (nama ≥ 3 huruf, kode peserta, atau NIK 16 angka). NIK dikirim lewat formulir POST dan dicocokkan via HMAC, tidak masuk URL atau log |
| `/selektor/peserta/{id}` | Selektor | profil untuk dicocokkan dengan KTP (nama, tanggal lahir, NIK samaran), riwayat pendaftaran, tombol **Ganti PIN** |
| `/pengurus/kelas?status=` | Pengurus inti | REQ-F11: semua kelas (filter status), jumlah sesi dan peserta, tombol **Buat kelas** |
| `/pengurus/kelas/baru`, `/pengurus/kelas/{id}` | Pengurus inti | formulir data kelas + jadwal 10 sesi; kartu **Status kelas** dengan satu tombol langkah berikutnya (Buka pendaftaran / Mulai kelas / Selesaikan kelas) dan alasan bila belum bisa; kelas BERJALAN/SELESAI hanya baca |
| `/pengurus/audit?jenis=&dari=&sampai=` | Pengurus inti | jejak audit, hanya baca (REQ-D05) |
| `/instruktur/presensi?kelas=&sesi=` | Instruktur (kelas BERJALAN yang diampu) | peserta DISETUJUI (nama saja), 10 sesi; tersimpan di HP (IndexedDB) lalu dikirim saat ada sinyal |

Belum login → dialihkan ke `/masuk?ke=…`; peran lain → 403.

## Pemuda (REQ-F06) dan surat (REQ-D06)

| Halaman | Catatan |
|---|---|
| `/pemuda/masuk` | kode peserta (boleh huruf kecil / tanpa `DM-`) + PIN 6 angka; dikunci 5× salah / 15 menit per kode |
| `/pemuda/status` | "Status saya": semua pendaftaran milik sendiri, kehadiran 10 sesi, nilai, hasil (Lulus/Tidak lulus hanya setelah disahkan; sebelumnya "Menunggu pengesahan"), kartu surat |
| `/pemuda/surat/{pendaftaran_id}` | PDF; hanya pemilik (lainnya 403) dan hanya LULUS yang sudah disahkan (lainnya 409 `ERR_LETTER_NOT_AVAILABLE`) |
| `POST /keluar` | sesi Pemuda berakhir, kembali ke `/pemuda/masuk` |

Sesi Pemuda (`pesertaId`) terpisah dari sesi staf (`penggunaId`) di cookie yang sama; login salah satunya mengganti ID sesi.

**Surat** (`services/surat.js`, `lib/surat-pdf.js`, pustaka `pdfkit`, font standar PDF, tanpa peramban headless; ±3 kB per PDF):
terbit di **transaksi pengesahan yang sama** untuk setiap peserta LULUS (tanggal terbit = tanggal pengesahan, metrik M4).
Nomor `SKHP/DM/<tahun>/<urut 4 digit>` urut per tahun (baris surat tahun itu dikunci, UNIQUE sebagai pengaman terakhir).
`total_jp` = jumlah `durasi_jp` 10 sesi. Audit: aktor `SISTEM`, entitas `SURAT`, aksi `TERBITKAN_SURAT`, nilai sesudah = nomor.
Berkas ditulis ke `SURAT_DIR` (bawaan `storage/surat/`, di luar `public/`, tidak masuk git) sesudah commit; bila berkas hilang,
dibuat ulang dari basis data saat diunduh. Kelas yang sudah disahkan sebelum fitur ini ada: suratnya terbit saat pertama diunduh.
Nama dokumen "Surat Keterangan Hasil Pelatihan DayaMuda"; kata "sertifikat" hanya muncul di kalimat wajib
"Dokumen internal Karang Taruna, bukan sertifikat kompetensi." Isi: nama, dusun/RW, kelas, periode, total JP (dengan rincian per sesi),
kehadiran, nilai, tanggal pengesahan, nama pengesah. **Tanpa NIK, tanggal lahir, dan kode peserta.**

### Usulan kasus uji REQ-D06 (G1 Bab 9 belum punya)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| TC-006 | Kelas 10 sesi dengan JP 3,4,4,4,4,4,4,4,4,5; peserta 9 HADIR + nilai 88,50 dan peserta 8 HADIR + 74,90; Pengurus inti mengesahkan; Pemuda mengunduh surat | Hanya peserta LULUS dapat surat (yang lain 409); nomor `SKHP/DM/2027/0001`, `…/0002` unik; total 40 JP; PDF memuat kalimat penafian dan kata "sertifikat" hanya di kalimat itu; Pemuda lain → 403; audit `TERBITKAN_SURAT` tanpa NIK |

Diuji di `test/pemuda.test.js` (integrasi) dan `test/pemuda-unit.test.js`.

## Keputusan sementara (di luar G1)

- **Dashboard pilih kelas dan silabus** (prototipe atas permintaan Deveror, 12 Des 2026; perlu dibahas dengan tim). G1 tidak menyebut
  halaman kelas atau silabus. Calon peserta kini membuka `/kelas` (beranda publik, menggantikan formulir sebagai halaman pertama tamu):
  satu kartu M3 per kelas DIBUKA (nama, jenis keterampilan, deskripsi singkat, tanggal mulai–selesai, 10 sesi · JP, instruktur, sisa tempat)
  dengan **Daftar sekarang** (membuka `/pendaftaran?kelas=` dengan kelas terpilih) dan **Lihat silabus** (`/kelas/{id}`: topik, tanggal, jam, JP
  tiap sesi). Kelas KUOTA_PENUH tetap tampil di belakang dengan tombol nonaktif. Perubahan basis data hanya satu kolom opsional
  `kelas_pelatihan.deskripsi` (`003_kelas_deskripsi.sql`); **topik sesi memakai `sesi_pelatihan.keterangan` yang sudah ada di G1**.
  Formulir pendaftaran, validasi, dan aturan G1 tidak berubah (hanya tombol kembali tamu ke `/kelas` dan tautan "Lihat silabus" di ringkasan kelas).
  Data contoh: deskripsi + topik untuk Menjahit Dasar dan Servis Ponsel, ditambah Budidaya Lele Bioflok (DIBUKA) dan Desain Grafis dengan HP
  (KUOTA_PENUH). `npm run db:isi` di basis data lama mengisi deskripsi/topik yang masih kosong tanpa menimpa isian lain.
  Deskripsi dan topik kini diisi Pengurus inti di `/pengurus/kelas/{id}` (REQ-F11). Berkas: `services/kelas.js`,
  `views/pages/kelas*.ejs`. Uji: `test/kelas.test.js`.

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

- **Presensi terkunci setelah pengesahan** (disetujui Deveror, 10 Des 2026). Begitu hasil kelulusan satu kelas disahkan, `batch-sync`
  menolak setiap perubahan presensi kelas itu **per item** dengan kode `PRESENSI_TERKUNCI` (jawaban 200 + `presensi_terkunci: true`),
  bukan 409 untuk seluruh paket: HP Instruktur membuang antrean yang tidak mungkin diterima, jadi tidak mengirim ulang terus-menerus.
  Kiriman ulang yang isinya sama tetap dihitung `duplikat_dilewati`. Halaman presensi menampilkan pita "Presensi terkunci" (siapa dan kapan
  disahkan), pilihan status dinonaktifkan, tombol Simpan disembunyikan. G1 hanya mengunci nilai (REQ-F04); bila tim memutuskan lain,
  ubah `TOLAK.PRESENSI_TERKUNCI` di `services/presensi.js`.

## Keputusan penilaian (G1 ambigu)

- **Nama Selektor tidak ditampilkan ke Pemuda**: "Diputuskan oleh Selektor" atau "Sistem" (tolak otomatis). G1 hanya meminta status + alasan.
- **Nilai tampil ke Pemuda sebelum disahkan** (matriks G1 5.3: UC-06 Lihat milik sendiri), tetapi status Lulus/Tidak lulus baru tampil setelah sah.
- **Surat tanpa kode peserta dan tanggal lahir**: kode peserta adalah separuh data login; tanggal lahir tidak perlu untuk keterangan internal.
- **Unduhan surat tidak diaudit**, hanya penerbitannya (REQ-D05 menyebut "surat"; dibaca sebagai penerbitan).
- **Staf belum bisa mengunduh surat** peserta; G1 hanya menyebut Pemuda.

- **Kelola kelas (REQ-F11) mengikuti state machine KelasPelatihan G2** (dibangun 16 Des 2026). Hal yang tidak diatur G1/G2 dan
  diputuskan sendiri, perlu dibahas dengan tim:
  - Data kelas dan jadwal boleh diubah saat DRAF, DIBUKA, dan KUOTA_PENUH; terkunci saat BERJALAN/SELESAI (presensi dan nilai menempel
    pada sesi). Setelah DIBUKA, **kuota terkunci** (kuota dijaga PenjagaKuota saat seleksi; menaikkan/menurunkan kuota di tengah jalan
    perlu aturan baru untuk KUOTA_PENUH) dan jadwal harus tetap 10 sesi. Sesi hanya bisa dihapus saat DRAF.
  - Sesi harus berada di antara tanggal mulai dan selesai kelas, dan berurutan (sesi berikutnya mulai setelah sesi sebelumnya selesai).
  - `mulai()` syaratnya hari ini (zona desa) ≥ `tanggal_mulai`; `selesaikan()` syaratnya waktu selesai sesi ke-10 sudah lewat dan setiap peserta DISETUJUI punya presensi (HADIR/IZIN/ALFA) di sesi 1–10. Tanpa syarat presensi, kelas bisa SELESAI padahal presensi hanya diterima saat BERJALAN, sehingga hasil macet di BELUM_DAPAT_DIEVALUASI dan tidak bisa disahkan (G1 P-3.3/P-3.4).
  - Tolak otomatis saat kelas mulai memakai aksi audit yang sama dengan kuota penuh (`TOLAK_OTOMATIS`, aktor SISTEM, `diputuskan_oleh` NULL)
    dengan alasan "Pendaftaran ditutup karena kelas sudah dimulai". Label aksi di halaman audit diubah dari "Menolak otomatis (kuota penuh)"
    menjadi "Menolak otomatis"; penyebabnya tampil di baris Alasan.
  - Kode galat baru (G1/G2 tidak menyebutkan): `ERR_CLASS_LOCKED`, `ERR_INVALID_TRANSITION`, `ERR_SESSIONS_INCOMPLETE`, `ERR_TOO_EARLY`, `ERR_ATTENDANCE_INCOMPLETE`.
    Rute dan kode galat lama tidak diubah.
  - Audit: `BUAT_KELAS`, satu baris `UBAH_KELAS` per kolom yang berubah ("Kuota: 25" → "Kuota: 20"), satu baris `ATUR_SESI`/`HAPUS_SESI`
    per sesi, dan `BUKA_KELAS`/`MULAI_KELAS`/`SELESAIKAN_KELAS`, semuanya entitas KELAS.
  Berkas: `services/kelola-kelas.js`, `views/pages/kelola-kelas*.ejs`, `public/js/pages/kelola-kelas.js`. Uji: `test/kelola-kelas.test.js`.

## Celah yang diketahui

- Penghitung login gagal (staf dan Pemuda) disimpan di memori proses (`lib/batas-masuk.js`): hilang saat server dimulai ulang.
- PDF memakai font standar (WinAnsi): nama dengan huruf di luar Latin tidak tercetak benar.
- Pembatalan surat (`status_surat = DIBATALKAN`) sudah dihormati saat unduh, tetapi belum ada layar untuk membatalkan.

### Mencoba alur lengkap (kelas Roasting Kopi Lokal)

`npm run db:isi` mencetak kode peserta kelas *Roasting Kopi Lokal* (`DM-RSTK22` … `DM-RSTK33`, PIN semua `604281`).
1. Masuk `instruktur` → `/instruktur/nilai`: isi nilai Hesti Wulandari. `/instruktur/presensi` sesi 10: isi presensi Irfan Hakim.
2. Masuk `pengurus` → `/pengurus/kelulusan` → Sahkan (surat terbit untuk yang lulus).
3. `/instruktur/presensi` kelas Roasting sekarang menampilkan "Presensi terkunci".
4. `/pemuda/masuk` dengan `DM-RSTK25` (Dian Puspita, lulus) → Status saya → Unduh PDF. `DM-RSTK22` (Agus Salim, 74,90) melihat "Tidak lulus" tanpa surat.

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

- Token warna: `npm run tokens` membangkitkan `theme/m3-colors.json` dari seed `#6750A4` (ungu baseline M3, sesuai desain Pen.dev; + success/warning yang dikalemkan).
- Komponen (partial EJS): `views/partials/`. Katalog `/komponen` sudah dihapus (12 Des 2026).
- Beranda `/` tidak punya halaman sendiri: tamu dialihkan ke `/pendaftaran` (top app bar punya pintasan Masuk staf,
  di bawah formulir ada tautan Cek status pendaftaran dan Masuk staf), staf ke halaman awal perannya, Pemuda yang
  sudah masuk ke `/pemuda/status`.
- Label status Bahasa Indonesia: `lib/labels.js` (kode enum tidak tampil ke pengguna).
- **Halaman galat (12 Des 2026):** `views/pages/galat.ejs` + `lib/halaman-galat.js` (`tampilGalat(req, res, status, ubah)`)
  menggantikan `terlarang.ejs` dan semua jawaban teks polos di halaman. Angka kode (display large) di wadah tonal 28 px
  dengan ikon (`search_off` 404, `lock` 403 berwarna error, `schedule` 409, `error` 500).
  - 404: semua alamat halaman yang tidak dikenal (termasuk alamat lama `/komponen`, berkas statis yang tidak ada, POST
    ke alamat asing), juga kelas, pendaftaran, dan peserta yang tidak ada. Alamat `/api/...` tetap JSON `ERR_NOT_FOUND`.
  - 403 "Kamu tidak punya akses": peran salah di halaman staf (`halamanPeran`) dan surat Pemuda milik orang lain.
    Surat nomor yang tidak ada dijawab 403 dengan halaman yang sama persis, jadi tidak membocorkan apakah data ada.
  - 500 dan galat lain di halaman: teks umum, tanpa jejak galat atau path server (jejak hanya di log server).
  - Tombol kembali: tamu ke `/kelas`, Pemuda ke `/pemuda/status`, Selektor/Pengurus inti ke `/selektor/antrean`,
    Instruktur ke `/instruktur/presensi`. Staf dan Pemuda tetap mendapat rail/drawer perannya; tamu tampilan polos.
  - Tes: `test/galat.test.js`.
- Pendaftaran adalah satu formulir nyata (12 Des 2026): strip chip "Prototipe · keadaan contoh" dan `?contoh=` sudah
  dihapus. Galat NIK, usia, persetujuan, dan peringatan wilayah muncul dari pemeriksaan di browser; sudah terdaftar,
  batas pengajuan, dan tanda terima dari jawaban `POST /api/v1/pendaftaran`. Di layar ≥ 1000 px: formulir + kolom
  ringkasan kelas di kanan.
- **Halaman masuk (penyimpangan terarah dari M3, 11 Des 2026):** `/masuk` dan `/pemuda/masuk` memakai tata letak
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
