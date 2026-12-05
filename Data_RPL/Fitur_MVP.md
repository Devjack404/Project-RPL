# DayaMuda: Fitur MVP

Acuan utama: [DayaMuda_G1.md](DayaMuda_G1.md).

G1 tidak memakai istilah "MVP". Di file ini **MVP = semua kebutuhan prioritas Must** (12 dari 21, G1 3.1). Should dan Could dikerjakan sesudahnya.

## 1. Peran pengguna

| Peran | Tugas |
|---|---|
| Pemuda | Daftar kelas, lihat status dan hasil, unduh surat |
| Selektor | Setujui atau tolak pendaftar |
| Instruktur | Isi presensi dan nilai praktik |
| Pengurus inti | Kelola kelas, sahkan kelulusan, lihat laporan dan audit |

## 2. Fitur MVP (Must)

### Pendaftaran

- [ ] **REQ-F01 Pendaftaran terpusat**
  - Isian: kelas, nama, NIK, tanggal lahir, jenis kelamin, dusun/RW, nomor WA, PIN 6 digit, persetujuan data
  - Hasil: status DIAJUKAN + kode peserta; waktu dari server
  - Ditolak bila: tanpa persetujuan, atau NIK sama mendaftar dua kali di kelas yang sama
- [ ] **REQ-D03 Batas usia**
  - 18 sampai 29 tahun (tepat 30 ditolak), dihitung dari tanggal server
- [ ] **REQ-D04 Cek NIK**
  - Tepat 16 angka
  - Digit 7–8: tanggal 01–31 (perempuan 41–71)
  - Digit 9–10: bulan 01–12
  - Digit 7–12 cocok dengan tanggal lahir dan jenis kelamin
  - Tidak semua angka sama; 4 digit terakhir bukan 0000
  - Kode kecamatan berbeda: hanya peringatan
  - Tidak ada unggah foto KTP/KK

### Seleksi

- [ ] **REQ-F02 Verifikasi berurutan**
  - Antrean dari yang paling awal daftar; NIK tersamar
  - Tolak wajib pakai alasan; keputusan tidak bisa diulang
- [ ] **REQ-D01 Kuota**
  - Maksimal 30; dua persetujuan bersamaan di posisi 29 hanya satu yang berhasil
  - Setelah penuh, sisa antrean otomatis ditolak

### Pelatihan

- [ ] **REQ-F03 Presensi per sesi**
  - 10 sesi; status HADIR, IZIN, ALFA
  - Hanya peserta DISETUJUI; koreksi dicatat di audit beserta alasan
- [ ] **REQ-N02 Presensi offline**
  - 30 presensi tersimpan tanpa sinyal; terkirim ≤ 5 detik; tidak dobel
- [ ] **REQ-F04 Nilai uji praktik**
  - Diisi setelah sesi ke-10; 0,00–100,00 (maksimal dua desimal)
  - Perubahan dicatat di audit; terkunci setelah disahkan

### Kelulusan dan surat

- [ ] **REQ-D02 Kelulusan dua syarat**
  - LULUS: HADIR ≥ 8 **dan** nilai ≥ 75,00 (tanpa pembulatan); IZIN bukan hadir
  - Data belum lengkap: BELUM_DAPAT_DIEVALUASI, tombol Sahkan tidak aktif
  - Berlaku setelah disahkan Pengurus inti
- [ ] **REQ-D06 Surat Keterangan Hasil Pelatihan (PDF)**
  - Hanya peserta LULUS yang sudah disahkan; diunduh Pemuda
  - Nomor registrasi unik; total JP = jumlah durasi 10 sesi
  - Tidak memakai kata "sertifikat" sebagai nama dokumen; tertulis "dokumen internal Karang Taruna, bukan sertifikat kompetensi"

### Keamanan dan catatan

- [ ] **REQ-D05 Jejak audit**
  - Mencatat seleksi, koreksi presensi, nilai, pengesahan, surat
  - Tidak bisa diubah atau dihapus; tanpa NIK utuh
- [ ] **REQ-N01 Keamanan NIK dan hak akses**
  - NIK utuh hanya di halaman detail Selektor

## 3. Hal yang dibutuhkan MVP tetapi bukan Must

| Kebutuhan | Alasan |
|---|---|
| Login (UC-01) | Semua use case selain pendaftaran mensyaratkan login (G1 4.1) |
| Data kelas, 10 sesi, akun staf | REQ-F11 (kelola kelas) hanya Should; G1 membolehkan kelas diisi sebagai **data contoh** untuk prototipe |
| Akses Pemuda (REQ-F06, Should) | REQ-D06 menyebut surat diunduh Pemuda, sehingga Pemuda perlu bisa login dan membuka hasilnya. Usul: ikut dikerjakan bersama MVP |

## 4. Setelah MVP

| ID | Fitur | Prioritas |
|---|---|---|
| REQ-F05 | Pendaftaran dibantu panitia | Should |
| REQ-F06 | Pemuda melihat status dan riwayat | Should |
| REQ-F07 | Laporan ringkas kegiatan | Should |
| REQ-F11 | Kelola kelas dan jadwal | Should |
| REQ-N03 | Kegunaan (tombol ≥ 48 px, label sederhana) | Should |
| REQ-N04 | Kinerja di Slow 3G, Chrome Android 100+ | Should |
| REQ-F08 | Pengunduran diri | Could |
| REQ-F09 | Profil penyelenggara | Could |
| REQ-F10 | Peringatan peserta kurang dari 20 | Could |

## 5. Tidak dikerjakan (Won't, G1 3.1)

Unggah foto KTP/KK, verifikasi wajah, sinkron Dukcapil, sertifikat kompetensi LSP/BNSP, lowongan kerja, pembayaran, video pelatihan, daftar cadangan.

## 6. Kasus uji awal (G1 3.5)

| ID | Skenario |
|---|---|
| TC-001 | Peserta ke-30 menutup kuota |
| TC-002 | 8 HADIR, nilai 74,90 → TIDAK_LULUS; pengesahan oleh Pengurus inti tercatat |
| TC-003 | 30 presensi offline terkirim tanpa dobel |
| TC-004 | Lahir 29 Okt 2008, daftar 28 Okt 2026 → ditolak |
| TC-005 | Antrean menampilkan NIK tersamar; Instruktur tidak mendapat NIK utuh |

REQ-D04 dan REQ-D06 belum punya kasus uji (G1 Bab 9).

## 7. Belum jelas di G1 (catatan analisis, perlu diputuskan tim)

- [ ] Orang yang sama mendaftar kelas kedua: bagaimana PIN dan data lama diperlakukan?
- [ ] Siapa yang mengubah kelas ke BERJALAN dan SELESAI?
- [ ] Nasib pendaftar DIAJUKAN saat kelas mulai?
- [ ] Ada peserta mundur saat KUOTA_PENUH: apakah kelas dibuka lagi?
- [ ] Kuota di bawah 30: pesan tolak masih menulis "30 peserta"
- [ ] Alur PIN sementara (REQ-F06) belum punya use case, endpoint, atau kolom penanda
- [ ] API login, kelas, nilai, pengesahan, surat, dan laporan belum dirinci
