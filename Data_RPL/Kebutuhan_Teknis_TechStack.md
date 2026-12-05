# DayaMuda: Kebutuhan Teknis & Tech Stack

Acuan utama: [DayaMuda_G1.md](DayaMuda_G1.md). Bagian 1–7 diambil dari G1. Bagian 8 adalah saran tambahan dan **bukan** isi G1.

## 1. Tech stack (G1 Bab 5)

| Lapisan | Teknologi |
|---|---|
| Bentuk aplikasi | Web klien-server, satu aplikasi (monolit) |
| Server | Node.js + Express |
| Basis data | MariaDB |
| Browser | PWA (Progressive Web App) |
| Offline | Service Worker (berkas aplikasi) + IndexedDB (antrean presensi) |
| Tampilan | Ringan, tanpa kerangka antarmuka besar |
| API | JSON, login lewat cookie sesi (tanpa `Authorization: Bearer`) |

Aturan arsitektur: hanya lapisan aplikasi yang boleh menyentuh basis data. Kunci rahasia tidak boleh sampai ke browser.

## 2. Target non-fungsional (G1 3.4)

Ini target rancangan yang akan diuji, bukan hasil pengukuran.

| ID | Prioritas | Target | Cara uji |
|---|---|---|---|
| REQ-N01 Keamanan | Must | NIK utuh hanya di halaman detail Selektor; tidak ada di respons lain, laporan, dan data di HP | Uji akses tiap peran; periksa IndexedDB |
| REQ-N02 Offline | Must | 30 presensi tersimpan tanpa sinyal; terkirim 100% dalam ≤ 5 detik setelah sinyal kembali, 0 dobel | Mode Offline Chrome DevTools; kirim batch sama dua kali |
| REQ-N03 Kegunaan | Should | Tombol presensi minimal 48 × 48 px; label tanpa istilah teknis | Ukur di DevTools; periksa daftar label |
| REQ-N04 Kinerja | Should | Halaman daftar dan presensi termuat ≤ 5 detik di Slow 3G; jalan di Chrome Android 100+ | Slow 3G di DevTools; Chrome Android 100 |

## 3. Keamanan (G1 5.4)

- [ ] Staf login dengan username + sandi; pemuda dengan kode peserta + PIN 6 digit
- [ ] Cookie sesi: `HttpOnly`, `Secure`, `SameSite=Strict`
- [ ] Server memeriksa peran di setiap permintaan
- [ ] Pemuda hanya bisa membuka data miliknya (cegah IDOR)
- [ ] Sandi dan PIN di-hash dengan Argon2id
- [ ] Login dikunci setelah 5 kali gagal dalam 15 menit
- [ ] Pendaftaran publik maksimal 3 per 10 menit per IP (Selektor yang login dikecualikan)
- [ ] Semua query berparameter (cegah SQL injection)
- [ ] Input diperiksa ulang di server dan ditampilkan aman (cegah XSS)
- [ ] Pesan galat tidak memuat NIK
- [ ] Kunci enkripsi NIK, kunci HMAC, dan sandi database di `.env`, tidak masuk repositori
- [ ] Akun database aplikasi hanya `INSERT` dan `SELECT` pada tabel audit

## 4. Penyimpanan NIK (G1 4.4)

| Kolom | Isi |
|---|---|
| `nik_enkripsi` | NIK terenkripsi, dibuka server hanya untuk halaman detail Selektor |
| `nik_hash` | HMAC-SHA256 berkunci, untuk mencegah NIK kembar |
| `nik_samaran` | Contoh `3302xxxxxxxx0012`, untuk antrean |

Laporan tidak memuat NIK sama sekali, termasuk yang samaran (REQ-F07).

## 5. Basis data (G1 Lampiran L2)

Semua kunci utama `BIGINT AUTO_INCREMENT`. Waktu disimpan sebagai waktu server (kecuali `dicatat_pada` presensi: waktu di HP). Tipe tiap kolom ada di Lampiran L2.

| Kode | Tabel | Aturan penting |
|---|---|---|
| E-01 | `PENGGUNA` | Peran: SELEKTOR, INSTRUKTUR, PENGURUS; `username` unik |
| E-02 | `PESERTA` | `kode_peserta` dan `nik_hash` unik |
| E-03 | `KELAS_PELATIHAN` | Kuota 1–30; status: DRAF, DIBUKA, KUOTA_PENUH, BERJALAN, SELESAI |
| E-04 | `SESI_PELATIHAN` | Nomor sesi 1–10, unik per kelas; durasi 1–10 JP |
| E-05 | `PENDAFTARAN` | Unik per peserta + kelas; status: DIAJUKAN, DISETUJUI, DITOLAK, MENGUNDURKAN_DIRI |
| E-06 | `PRESENSI` | Unik per pendaftaran + sesi; `sync_key` unik; status: HADIR, IZIN, ALFA |
| E-07 | `EVALUASI_PRAKTIK` | Satu per pendaftaran; nilai `DECIMAL(5,2)`; status: BELUM_DAPAT_DIEVALUASI, LULUS, TIDAK_LULUS |
| E-08 | `SURAT_HASIL` | Satu per pendaftaran; nomor registrasi unik; status: TERBIT, DIBATALKAN |
| E-09 | `AUDIT_LOG` | Hanya ditambah, tidak diubah atau dihapus; tanpa NIK utuh |

Profil penyelenggara (REQ-F09) disimpan sebagai pengaturan server, bukan tabel.

## 6. API yang sudah dirinci (G1 5.5)

| Endpoint | Akses | Fungsi | Kode galat |
|---|---|---|---|
| `POST /api/v1/pendaftaran` | Publik; cookie Selektor bila dibantu | Daftar kelas | 400 `ERR_INVALID_NIK`, 400 `ERR_AGE_OUT_OF_RANGE`, 409 `ERR_DUPLICATE_REGISTRATION`, 409 `ERR_CLASS_NOT_OPEN`, 422 `ERR_DATA_CONSENT_REQUIRED`, 429 `ERR_TOO_MANY_REQUESTS` |
| `PATCH /api/v1/seleksi/{pendaftaran_id}` | Selektor | Setujui atau tolak | 403 `ERR_FORBIDDEN_ROLE`, 409 `ERR_QUOTA_FULL`, 409 `ERR_ALREADY_DECIDED`, 422 `ERR_REASON_MANDATORY` |
| `POST /api/v1/presensi/batch-sync` | Instruktur | Kirim presensi offline | 400 `ERR_INVALID_BATCH_PAYLOAD`, 401 `ERR_UNAUTHORIZED_SESSION`, 403 `ERR_NOT_CLASS_INSTRUCTOR` |

Contoh isi permintaan dan jawaban ada di G1 5.5.

## 7. Logika teknis penting (G1 4.5)

**Kunci kuota (P-1.2):** buka transaksi → kunci baris kelas (`SELECT ... FOR UPDATE`) → hitung DISETUJUI → setujui bila kuota belum penuh → bila penuh, kelas jadi KUOTA_PENUH dan sisa antrean DITOLAK (pelaku audit: SISTEM) → tutup transaksi.

**Presensi offline (P-2):**

1. Saat online, simpan daftar peserta (nama saja) dan jadwal di IndexedDB
2. Instruktur mengisi presensi
3. Buat `sync_key` unik per peserta per sesi
4. Simpan di HP dengan tanda "belum terkirim"
5. Kirim satu paket saat ada sinyal atau tombol **Sinkronkan** ditekan
6. Server memeriksa Instruktur mengampu kelas itu
7. `sync_key` yang sudah ada dilewati; pasangan pendaftaran-sesi yang sama dengan kunci lain dianggap koreksi dan diaudit
8. Setelah server menjawab sukses, tandai "terkirim"

HP tidak menyimpan NIK. Bila kirim gagal atau sesi login habis, data di HP tetap aman.

## 8. Saran tambahan (BUKAN dari G1, perlu persetujuan tim)

| Kebutuhan | Saran library |
|---|---|
| Koneksi database | `mariadb` |
| IndexedDB | `idb` |
| Argon2id | `argon2` |
| Enkripsi NIK (AES-256-GCM) dan HMAC | `node:crypto` |
| Sesi login | `express-session` dengan penyimpanan MariaDB (butuh tabel sesi tambahan) |
| Validasi input | `zod` |
| Header keamanan dan pembatasan laju | `helmet`, `express-rate-limit` |
| Surat PDF | `pdfkit` |
| Pengujian | `node:test` |

Catatan: saat dipasang di server, Service Worker dan cookie `Secure` membutuhkan HTTPS.
