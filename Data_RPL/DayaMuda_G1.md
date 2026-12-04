# DOKUMEN KEBUTUHAN & MODEL TERSTRUKTUR (G1)

# DAYAMUDA: Sistem Pendaftaran dan Pelacakan Presensi serta Kelulusan Pelatihan Keterampilan Pemuda Desa Berbasis Web Offline-First

Snapshot Deliverable: G1- Kebutuhan & Model Terstruktur · Tema 2 Vokasi Pemuda: Pelatihan Keterampilan dan Penyaluran Kerja Lokal · Sub-masalah: pendaftaran dan pelacakan kelas pelatihan keterampilan desa (jadwal, kehadiran, kelulusan)

Dosen Pengampu:
Fahri Firdausillah, S.Kom, M.CS

Disusun oleh:

Nama Kelompok: Pemuda | Kelas: A11.43UG1

| NIM | Nama Anggota | Peran Proyek / Tanggung Jawab |
| --- | --- | --- |
| A11.2025.16225 | Saskia Nur Anisa | Koordinator Tim / Aspek B |
| A11.2025.16210 | Dhinie Lathifatu Wachidia | PJ Pemodelan / Aspek C |
| A11.2025.16445 | Juan Richard Samarera S. | PJ Aplikasi / Aspek A & E |
| A11.2025.16492 | Lukita Pratama Putra | PJ Kebutuhan / Aspek D |

PROGRAM STUDI TEKNIK INFORMATIKA
FAKULTAS TEKNOLOGI CERDAS
UNIVERSITAS DIAN NUSWANTORO
SEMARANG
2026

# BAB 0 Riwayat Versi

G1 memakai isi P05 revisi (P05 v2) sebagai patokan. Sesuai arahan dosen pada 30 Oktober 2026, berkas P05 v2 tidak diunggah ulang; seluruh perubahan dari P05 v1 (yang dikumpulkan) ke P05 v2 dicatat di 0.2 dan dirinci di Lampiran L1.

## 0.1 Riwayat versi dan pembagian kerja

| Versi | Tanggal | Gate | Ringkasan perubahan | Pengerjaan |
| --- | --- | --- | --- | --- |
| 3.0 | 1 Nov 2026 | G1 | Bab 3 kebutuhan (21 REQ) dan metrik dampak; Bab 4 use case, Flow Map, DFD, ERD, PSPEC; Bab 5 arsitektur, wireframe, keamanan, API; Bab 9 matriks ketertelusuran; Bab 10 deklarasi AI | Lihat tabel di bawah |
| 2.1 | 28 Okt 2026 | P05 (revisi) | P05 v2: pasal dan sumber diperbaiki, klaim tanpa bukti dihapus, istilah dan angka disamakan. Tidak diunggah ulang; rinciannya di 0.2 dan L1 | Seluruh tim |
| 2.0 | 18 Okt 2026 | P05 | Kajian domain 5 aspek; penggabungan draf dibantu AI (Antigravity). | Seluruh tim |
| 1.0 | 10 Okt 2026 | P03 | Topik, sub-masalah, lingkup, model proses (judul kerja VokaBina). | Seluruh tim |

Pembagian kerja G1 yang sebenarnya:

| Anggota | Bagian G1 yang dikerjakan |
| --- | --- |
| Dhinie Lathifatu Wachidia | Draf langkah ganjil: temuan domain, daftar kebutuhan dan MoSCoW, use case, DFD, PSPEC, arsitektur |
| Juan Richard Samarera S. | Draf langkah genap: kebutuhan terstruktur, validasi, Flow Map as-is/to-be, ERD dan kamus data, silang-periksa, keamanan, API, wireframe; memilih MariaDB dan Node.js dengan Express |
| Saskia Nur Anisa | Koordinator integrasi dokumen G1, menyelaraskan hasil kerja anggota, memeriksa konsistensi, menindaklanjuti revisi, dan menyunting dokumen akhir dengan bantuan AI. |
| Lukita Pratama Putra |  |

## 0.2 Ringkasan perubahan P05 v1 ke P05 v2

Nomor temuan di G1 mengikuti P05 v2 (KD-01 s.d. KD-22, SH-01 s.d. SH-07). Perubahan utama: dasar usia minimal 18 diganti dari KUHPerdata Ps 330 (yang ternyata menyebut 21 tahun) ke UU 27/2022 Ps 25 ayat (2); dasar kuota 30 diganti ke rasio 1:30 Permenaker 6/2025 Ps 14 ayat (2) huruf a; KD-07 ditambah status “Belum dapat dievaluasi” dan pengesahan; KD-09 menegaskan NIK hanya menunjukkan kecamatan; bukti lapangan tanpa dasar (angka 3–5 hari, uji sinyal, spesifikasi HP) dihapus; KD-18 s.d. KD-20 yang dulu hanya disebut kini ditulis lengkap. Tabel konversi nomor dan rincian setiap perubahan ada di Lampiran L1.

Keputusan G1 yang sengaja berbeda dari P05 v2, beserta alasannya:

Status presensi ditambah IZIN (HADIR, IZIN, ALFA); hanya HADIR yang dihitung untuk kelulusan. Alasan: izin perlu dibedakan dari mangkir di catatan, tanpa mengubah aturan kelulusan.

“Mengikuti” tidak menjadi status pendaftaran; peserta tetap DISETUJUI dan kelasnya berstatus BERJALAN. Alasan: satu fakta cukup disimpan di satu tempat.

“Belum dapat dievaluasi” ditentukan dari data yang sudah diterima server (10 sesi lengkap dan nilai ada). Alasan: server tidak bisa tahu data yang masih tertahan di HP Instruktur.

Cek NIK ditambah dua aturan sederhana (tidak semua angka sama; 4 digit akhir bukan 0000), sesuai arahan dosen untuk memakai pemeriksaan sederhana, bukan sinkron ke Dukcapil.

Ditambah REQ-F11 (kelola kelas dan jadwal) karena proses P-5 dan UC-04 belum punya kebutuhan asal.

# BAB 3 Kebutuhan

DayaMuda punya 21 kebutuhan: 11 fungsional (REQ-F), 6 domain (REQ-D), dan 4 non-fungsional (REQ-N). Must berjumlah 12 dari 21 (57%), di bawah batas 60%. REQ-D adalah kebutuhan domain, yaitu aturan yang bersumber dari regulasi atau kebijakan bidang pelatihan, bukan “kebutuhan data”.

## 3.1 Prioritas dan lingkup

Prioritas MoSCoW: Must 12 (REQ-F01–F04, REQ-D01–D06, REQ-N01, REQ-N02), Should 6 (REQ-F05, F06, F07, F11, REQ-N03, N04), Could 3 (REQ-F08, F09, F10). Asal dan prioritas tiap kebutuhan tertulis di templatnya (3.2–3.4) dan di matriks Bab 9. Di luar lingkup (Won’t): unggah foto KTP/KK, verifikasi wajah, sinkron ke Dukcapil, sertifikat kompetensi LSP/BNSP, lowongan kerja, pembayaran, video pelatihan, dan daftar cadangan.

## 3.2 Spesifikasi kebutuhan fungsional

### REQ-F01: Pendaftaran terpusat

Aktor: Pemuda · Asal: KD-10, KD-19, SH-01 · Prioritas: Must · Prasyarat: kelas berstatus DIBUKA

Masukan: kelas, nama, NIK, tanggal lahir, jenis kelamin, dusun/RW, nomor WA, PIN 6 digit, centang persetujuan data

Proses: sistem menjalankan pemeriksaan REQ-D03 dan REQ-D04, lalu menyimpan pengajuan dengan waktu server

Keluaran: pendaftaran berstatus DIAJUKAN dan tanda terima berisi kode peserta

Kriteria penerimaan: (1) pengajuan yang lolos tersimpan sebagai DIAJUKAN dengan created_at dari server, bukan dari HP; (2) NIK yang sama ditolak bila mendaftar dua kali ke kelas yang sama; (3) pengajuan tanpa persetujuan data ditolak

### REQ-F02: Verifikasi pendaftar berurutan

Aktor: Selektor · Asal: KD-02, KD-11 (Permenaker 6/2025 Ps 20 sebagai acuan), SH-04 · Prioritas: Must · Prasyarat: Selektor login; ada pendaftaran DIAJUKAN

Masukan: keputusan Setujui atau Tolak, alasan penolakan

Proses: sistem menampilkan antrean mulai dari yang paling awal mendaftar, lalu menyimpan keputusan beserta pelaku dan waktunya

Keluaran: status DISETUJUI atau DITOLAK; status dan alasan bisa dilihat pendaftar (REQ-F06)

Kriteria penerimaan: (1) antrean urut created_at naik dan NIK tampil tersamar; (2) Tolak tanpa alasan ditolak sistem; (3) pendaftaran yang sudah diputuskan tidak bisa diputuskan ulang

### REQ-F03: Presensi per sesi

Aktor: Instruktur · Asal: KD-15, SH-02 · Prioritas: Must · Prasyarat: Instruktur mengampu kelas berstatus BERJALAN

Masukan: nomor sesi (1–10) dan status HADIR, IZIN, atau ALFA per peserta

Proses: sistem menyimpan satu catatan per peserta per sesi (online, atau lewat REQ-N02 saat offline)

Keluaran: catatan presensi; riwayat presensi untuk Pemuda

Kriteria penerimaan: (1) yang muncul hanya peserta DISETUJUI di kelas itu; (2) satu peserta punya satu catatan per sesi, dan koreksi setelah tersimpan di server tercatat di audit beserta alasannya; (3) status di luar tiga pilihan ditolak

### REQ-F04: Nilai uji praktik

Aktor: Instruktur · Asal: KD-07, KD-15, SH-02 · Prioritas: Must · Prasyarat: sesi ke-10 sudah berlangsung

Masukan: nilai 0,00–100,00 per peserta

Proses: sistem memeriksa rentang nilai lalu menyimpannya; evaluasi REQ-D02 dijalankan ulang

Keluaran: nilai tersimpan di data evaluasi

Kriteria penerimaan: (1) nilai di luar 0–100 atau lebih dari dua desimal ditolak; (2) nilai tidak bisa diubah setelah hasil disahkan; (3) perubahan nilai sebelum disahkan tercatat di audit

### REQ-F05: Pendaftaran dibantu panitia

Aktor: Selektor · Asal: KD-16, KD-17, SH-04 · Prioritas: Should · Prasyarat: Selektor login

Masukan: sama dengan REQ-F01; PIN diketik sendiri oleh pemuda di perangkat

Proses: sistem menyimpan pendaftaran atas nama pemuda dengan penanda petugas

Keluaran: pendaftaran DIAJUKAN dengan didaftarkan_oleh terisi

Kriteria penerimaan: (1) didaftarkan_oleh berisi akun Selektor; (2) batas 3 pengajuan per 10 menit per alamat IP tidak berlaku bagi Selektor yang login; (3) pemeriksaan data sama persis dengan REQ-F01

### REQ-F06: Pemuda melihat status dan riwayat

Aktor: Pemuda · Asal: KD-02, KD-11, SH-01 · Prioritas: Should · Prasyarat: punya kode peserta dan PIN

Masukan: kode peserta dan PIN 6 digit

Proses: sistem memeriksa kode dan PIN, lalu mengambil data milik peserta itu saja. NIK dan tanggal lahir tidak dipakai untuk login karena mudah diketahui orang lain. Bila lupa PIN, pemuda datang ke Selektor yang membuat PIN sementara; tindakan itu tercatat di audit

Keluaran: status pendaftaran, alasan penolakan, riwayat presensi, nilai dan status kelulusan, tautan surat (REQ-D06)

Kriteria penerimaan: (1) membuka data peserta lain dijawab 403 (ditolak); (2) NIK tidak ditampilkan; (3) setelah 5 kali PIN salah dalam 15 menit, login dikunci sementara

### REQ-F07: Laporan ringkas kegiatan

Aktor: Pengurus inti · Asal: KD-13, KD-14, SH-03, SH-05 · Prioritas: Should · Prasyarat: kelas sudah punya data

Masukan: pilihan kelas

Proses: sistem menghitung jumlah pendaftar, disetujui, ditolak, mundur, rata-rata kehadiran, lulus, dan tidak lulus

Keluaran: laporan ringkas yang bisa diteruskan ke perangkat desa di luar sistem

Kriteria penerimaan: (1) laporan tidak memuat NIK, utuh maupun samaran; (2) setiap angka sama dengan hitungan langsung dari data

### REQ-F08: Pengunduran diri

Aktor: Pemuda · Asal: KD-22, SH-01 · Prioritas: Could · Prasyarat: status DIAJUKAN atau DISETUJUI; kelas belum SELESAI

Masukan: permintaan mundur dan alasan (boleh kosong)

Proses: sistem mengubah status dan mencatatnya di audit

Keluaran: status MENGUNDURKAN_DIRI

Kriteria penerimaan: (1) slot tidak diisi otomatis oleh pendaftar lain; (2) peserta yang mundur tidak muncul lagi di daftar presensi

### REQ-F09: Profil penyelenggara

Aktor: Pengurus inti · Asal: KD-01 (Permenaker 6/2025 Ps 1 angka 9–10 sebagai acuan; Permensos 9/2025 Ps 17) · Prioritas: Could · Prasyarat: tidak ada

Masukan: nama Karang Taruna, alamat, kontak, VIN (boleh kosong)

Proses: disimpan sebagai pengaturan server, bukan tabel data

Keluaran: identitas penyelenggara di surat dan laporan

Kriteria penerimaan: (1) profil tersimpan walau VIN kosong; (2) VIN kosong tidak menghalangi pembukaan kelas

### REQ-F10: Peringatan peserta kurang dari 20

Aktor: Pengurus inti · Asal: KD-03 (Permendesa PDTT 5/2024 Ps 13 ayat (1) sebagai acuan) · Prioritas: Could · Prasyarat: kelas DIBUKA atau KUOTA_PENUH

Masukan: jumlah peserta DISETUJUI (dihitung sistem)

Proses: sistem membandingkan jumlah dengan angka 20

Keluaran: pesan peringatan di layar informasi kuota

Kriteria penerimaan: (1) peringatan muncul selama peserta disetujui kurang dari 20; (2) peringatan tidak memblokir proses apa pun

### REQ-F11: Kelola kelas dan jadwal

Aktor: Pengurus inti · Asal: KD-03 (kuota diatur per kelas, bawaan 30), KD-07 (10 sesi), KD-21 (jam pelatihan per sesi), SH-03 · Prioritas: Should · Prasyarat: akun Instruktur sudah ada

Masukan: nama kelas, jenis keterampilan, tanggal mulai dan selesai, kuota (1–30), Instruktur, waktu dan durasi JP untuk 10 sesi

Proses: sistem menyimpan kelas sebagai DRAF, lalu mengubahnya ke DIBUKA atas perintah Pengurus inti

Keluaran: data kelas dan 10 sesi

Kriteria penerimaan: (1) kelas tidak bisa DIBUKA sebelum 10 sesi lengkap; (2) kuota di atas 30 ditolak; (3) Instruktur harus akun berperan INSTRUKTUR. Untuk prototipe, kelas boleh diisi sebagai data contoh.

## 3.3 Spesifikasi kebutuhan domain

### REQ-D01: Kuota dan tolak otomatis

Aktor: Sistem, dipicu keputusan Selektor · Asal: KD-03; Permenaker 6/2025 Ps 14 ayat (2) huruf a (rasio 1 instruktur : 30 peserta) · Prioritas: Must · Prasyarat: Selektor menekan Setujui

Masukan: pendaftaran yang disetujui, kuota kelas

Proses: dalam satu transaksi, sistem mengunci data kelas, menghitung peserta DISETUJUI, lalu menyetujui hanya bila kuota belum penuh

Keluaran: status DISETUJUI; saat kuota tercapai, kelas menjadi KUOTA_PENUH dan semua yang masih DIAJUKAN menjadi DITOLAK

Kriteria penerimaan: (1) bila dua Selektor menyetujui bersamaan saat terisi 29 dari 30, hanya satu yang berhasil dan yang lain dijawab 409; (2) setelah peserta ke-30, sisa antrean ditolak dengan alasan “Kuota kelas telah terpenuhi (30 peserta)” dan pelaku audit SISTEM

### REQ-D02: Kelulusan dua syarat

Aktor: Sistem; Pengurus inti mengesahkan · Asal: KD-07; Permenaker 6/2025 Ps 33 (acuan ambang 80%) · Prioritas: Must · Prasyarat: presensi 10 sesi dan nilai praktik sudah diterima server

Masukan: jumlah HADIR dan nilai praktik

Proses: tabel keputusan di 4.5 (PSPEC P-3.3)

Keluaran: LULUS, TIDAK_LULUS, atau BELUM_DAPAT_DIEVALUASI; berlaku setelah disahkan

Kriteria penerimaan: (1) 8 HADIR dan nilai 75,00 → LULUS; 8 HADIR dan 74,99 → TIDAK_LULUS; 7 HADIR dan 90 → TIDAK_LULUS; (2) IZIN tidak dihitung hadir; (3) data belum lengkap → BELUM_DAPAT_DIEVALUASI dan tombol Sahkan tidak aktif

### REQ-D03: Batas usia

Aktor: Sistem · Asal: KD-08; Permenaker 6/2025 Ps 24; UU 27/2022 Ps 25 ayat (2) (data anak wajib izin orang tua) · Prioritas: Must · Prasyarat: pengajuan pendaftaran

Masukan: tanggal lahir, tanggal server saat dikirim

Proses: sistem menghitung usia dalam tahun penuh

Keluaran: diterima atau ditolak dengan pesan “Pendaftar wajib berusia 18 hingga 29 tahun”

Kriteria penerimaan: (1) tepat 18 tahun diterima, 17 tahun 364 hari ditolak; (2) 29 tahun 364 hari diterima, tepat 30 tahun ditolak

### REQ-D04: Pemeriksaan NIK sederhana

Aktor: Sistem; domisili dicek Selektor · Asal: KD-09; UU 27/2022 Ps 27 (data seperlunya); struktur NIK menurut SIRuSa BPS (PP 40/2019) · Prioritas: Must · Prasyarat: pengajuan pendaftaran

Masukan: NIK, tanggal lahir, jenis kelamin

Proses: enam aturan: (a) tepat 16 angka; (b) digit 7–8 tanggal 01–31, atau 41–71 untuk perempuan; (c) digit 9–10 bulan 01–12; (d) digit 7–12 cocok dengan tanggal lahir dan jenis kelamin; (e) tidak semua angka sama dan 4 digit terakhir bukan 0000; (f) kode kecamatan (digit 1–6) yang berbeda dari desa hanya memunculkan peringatan

Keluaran: NIK diterima, ditolak dengan pesan, atau diterima dengan peringatan

Kriteria penerimaan: (1) NIK 15 angka atau digit 7–12 yang tidak cocok ditolak; (2) warga pindahan dengan kode kecamatan lain tetap bisa mendaftar; (3) formulir tidak menyediakan unggah foto KTP/KK

### REQ-D05: Jejak audit

Aktor: Sistem · Asal: KD-06; UU 27/2022 Ps 31 (rekaman kegiatan pemrosesan) · Prioritas: Must · Prasyarat: ada keputusan atau perubahan penting

Masukan: pelaku, waktu server, aksi, status lama dan baru, alasan

Proses: sistem menambah satu baris audit; baris lama tidak pernah diubah

Keluaran: catatan audit yang bisa dibaca Pengurus inti

Kriteria penerimaan: (1) keputusan seleksi, koreksi presensi, nilai, pengesahan, dan surat semuanya tercatat; (2) akun aplikasi tidak punya hak mengubah atau menghapus audit; (3) NIK utuh tidak pernah masuk audit

### REQ-D06: Surat Keterangan Hasil Pelatihan

Aktor: Sistem; diunduh Pemuda · Asal: KD-04, KD-21; Permenaker 6/2025 Ps 34 ayat (1)–(2); UU 20/2003 Ps 61 ayat (3), Ps 67 ayat (1); JP: Permenaker 6/2025 Ps 28 ayat (4) · Prioritas: Must · Prasyarat: status LULUS sudah disahkan

Masukan: identitas peserta, kelas, durasi 10 sesi, tanggal pengesahan

Proses: sistem membuat PDF dan memberi nomor urut

Keluaran: PDF “Surat Keterangan Hasil Pelatihan DayaMuda”

Kriteria penerimaan: (1) hanya peserta LULUS yang sudah disahkan; (2) nomor registrasi unik dan total JP sama dengan jumlah durasi 10 sesi; (3) kata “sertifikat” tidak dipakai dan tertulis “dokumen internal Karang Taruna, bukan sertifikat kompetensi”

## 3.4 Kebutuhan non-fungsional

Keempat target adalah target rancangan yang akan diuji, bukan hasil pengukuran lapangan. Kolom kategori juga memuat prioritas.

| ID | Kategori | Asal | Target terukur | Cara uji |
| --- | --- | --- | --- | --- |
| REQ-N01 | Keamanan · Must | KD-05, KD-12; UU 27/2022 Ps 20, 27, 35, 39 | NIK utuh hanya di halaman detail untuk Selektor; 0 NIK utuh di respons lain, laporan, dan data di HP | Uji akses tiap peran sesuai matriks 5.3; periksa isi IndexedDB |
| REQ-N02 | Keandalan (3T, luring) · Must | KD-16, KD-18, SH-02 | 30 presensi tersimpan tanpa sinyal; setelah sinyal kembali 100% terkirim dalam ≤5 detik, 0 dobel | Mode Offline Chrome DevTools; kirim batch yang sama dua kali |
| REQ-N03 | Kegunaan · Should | KD-20, SH-01, SH-02 | Tombol presensi minimal 48 × 48 piksel; label layar tanpa istilah teknis | Ukur di DevTools; periksa daftar label |
| REQ-N04 | Kinerja dan kompatibilitas (3T, HP spesifikasi rendah) · Should | KD-16, SH-01 | Halaman daftar dan presensi termuat ≤5 detik pada profil Slow 3G; berjalan di Chrome Android versi 100 ke atas | Profil jaringan Slow 3G di DevTools, buka di Chrome Android versi 100 |

## 3.5 Validasi kebutuhan

Kebutuhan diperiksa dengan dua cara: tinjauan memakai daftar periksa (jelas, satu makna, punya asal, tidak bertentangan) dan uji keterujian dengan pertanyaan “bisakah kasus ujinya ditulis?”. Lima kebutuhan direvisi setelah diperiksa:

| ID | Masalah rumusan awal | Rumusan setelah revisi |
| --- | --- | --- |
| REQ-F02, REQ-D01 | “Urut duluan” bisa dibaca sebagai otomatis diterima; dua persetujuan bersamaan bisa menghasilkan peserta ke-31 | Antrean urut waktu, keputusan tetap oleh Selektor; persetujuan dalam satu transaksi yang mengunci data kelas |
| REQ-D02 | Tidak jelas apakah IZIN dihitung hadir dan apakah 74,5 dibulatkan | Hanya HADIR dihitung; nilai minimal 75,00 tanpa pembulatan |
| REQ-N02 | “Bisa offline” tidak punya ukuran | 30 presensi, terkirim ≤5 detik setelah sinyal kembali, 0 dobel |
| REQ-D03 | Tanggal acuan usia tidak disebut | Usia dihitung terhadap tanggal server saat formulir dikirim |
| REQ-D06 | Kata “sertifikat” menyiratkan sertifikat kompetensi resmi | “Surat Keterangan Hasil Pelatihan”, dokumen internal |

Kasus uji awal yang diturunkan (dipakai lagi di Bab 7 pada G3): TC-001 peserta ke-30 menutup kuota (REQ-D01); TC-002 8 HADIR dan nilai 74,90 menjadi TIDAK_LULUS, pengesahan oleh Pengurus inti tercatat (REQ-D02, REQ-D05); TC-003 30 presensi offline terkirim tanpa dobel (REQ-N02); TC-004 lahir 29 Okt 2008, daftar 28 Okt 2026, ditolak (REQ-D03); TC-005 antrean menampilkan NIK tersamar dan Instruktur tidak memperoleh NIK utuh (REQ-N01).

## 3.6 Rencana metrik dampak

| Metrik | Definisi | Cara mengumpulkan | Baseline (data sekunder) | Target | REQ penghasil data |
| --- | --- | --- | --- | --- | --- |
| M1 Tingkat kelulusan per angkatan | Peserta LULUS yang disahkan ÷ peserta DISETUJUI × 100% | Dihitung otomatis dari data evaluasi | 86,67% peserta uji dinyatakan kompeten (1.437 dari 1.660) di BPVP Bantaeng tahun 2023 [1]; pembanding uji sertifikasi, bukan pelatihan desa | ≥80% per angkatan | REQ-D02, REQ-F03, REQ-F04 |
| M2 Partisipasi pemuda desa | Jumlah pemuda 18–29 tahun yang DISETUJUI per tahun ÷ jumlah pemuda 18–29 tahun di desa × 100% | Pembilang dari aplikasi; penyebut dari data kependudukan desa | 90% angkatan kerja belum pernah ikut pelatihan bersertifikat (Direktur Eksekutif PMO Prakerja, Februari 2021, [2]); 76% penerima Kartu Prakerja tinggal di perkotaan (Sakernas Agustus 2020, [3]) | Minimal 20 pemuda desa per angkatan (ambang REQ-F10) | REQ-F01, REQ-F02, REQ-D01, REQ-D03 |
| M3 Rata-rata kehadiran | Jumlah HADIR ÷ (peserta × 10 sesi) × 100% per angkatan | Dihitung otomatis dari presensi | Belum ada data sekunder yang cocok; angkatan pertama dicatat sebagai baseline. Ambang 80% dari Permenaker 6/2025 Ps 33 dipakai sebagai acuan, bukan baseline | ≥80% | REQ-F03, REQ-N02 |
| M4 Waktu terbit surat | Hari dari tanggal selesai kelas sampai tanggal terbit surat | Dihitung dari data kelas dan surat | Belum ada data sekunder; angkatan pertama dicatat sebagai baseline | ≤7 hari | REQ-D06, REQ-F11 |

M3 dan M4 belum memiliki data sekunder yang sebanding, sehingga baseline diambil dari angkatan pertama dan dilaporkan apa adanya. Ambang Permenaker untuk M3 dipakai sebagai acuan target, bukan baseline.

Sumber baseline:

[1] BPVP Bantaeng, Laporan Kinerja Instansi Pemerintah (LKjIP) 2023, halaman 27, tabel 9. https://bpvpbantaeng.kemnaker.go.id/public/lkip/lkip_69f33125b33156.73878854.pdf

[2] Merdeka.com, "Mayoritas angkatan kerja Indonesia belum pernah ikut pelatihan bersertifikat", Februari 2021. https://www.merdeka.com/uang/mayoritas-angkatan-kerja-indonesia-belum-pernah-ikut-pelatihan-bersertifikat.html

[3] Sekretariat Kabinet RI, "Survei BPS ungkap program Kartu Prakerja tingkatkan keterampilan penerima". https://setkab.go.id/survei-bps-ungkap-program-kartu-prakerja-tingkatkan-keterampilan-penerima/

# BAB 4 Model Terstruktur

Model di bab ini memakai nomor yang sama di semua artefak: aktor = entitas luar DFD, penyimpanan D1–D8 = entitas ERD E-01 s.d. E-09, dan setiap PSPEC punya proses di DFD. Berkas sumber semua gambar ada di folder diagram/ repositori (Lampiran L3).

## 4.1 Use case

Bacaannya: empat aktor memakai sepuluh use case. Hanya UC-02 yang bisa dipakai tanpa login; semua use case lain mensyaratkan UC-01. Relasi include/extend tidak dipakai karena tidak ada perilaku bersama yang perlu dipisah. Alasan penolakan adalah langkah wajib di dalam UC-03, bukan use case extend. Pasangan use case dengan kebutuhan dan proses DFD-nya ada di matriks Bab 9.

## 4.2 Flow Map as-is dan to-be

Bacaannya: data peserta berpindah dari WhatsApp ke buku atau kertas, lalu ke HP pribadi pengurus, sebelum disusun menjadi LPJ. Kotak bergaris putus-putus adalah asumsi kelompok [A] yang belum diamati langsung; kotak bergaris utuh berasal dari wawancara [W] (P05 Aspek C).

Bacaannya: kolom Sistem DayaMuda mengambil alih tiga pekerjaan yang di as-is dikerjakan manual: menjaga kuota, merekap kehadiran dan nilai, serta mengetik surat. Keputusan tetap di tangan manusia: Selektor memutuskan pendaftar dan Pengurus inti mengesahkan kelulusan.

## 4.3 DFD konteks, level 1, dan level 2

Bacaannya: DayaMuda berhubungan dengan empat entitas luar. Perangkat desa (SH-05) tidak menjadi entitas luar karena laporan diteruskan Pengurus inti di luar sistem; LSP/BNSP (SH-06) adalah batas lingkup, bukan pengguna.

Bacaannya: DFD level 1 dipecah dua gambar agar terbaca saat dicetak. Tiap baris berisi satu proses: entitas luar di kiri, penyimpanan di kanan. Entitas dan penyimpanan yang sama digambar ulang per baris agar garis tidak bersilangan; nomor dan nama yang sama berarti satu simbol. Jejak audit (D7) ditulis oleh semua proses yang mengubah data.

Bacaannya: P-1 dipecah menjadi penerimaan pendaftaran (P-1.1), keputusan Selektor yang mengunci kuota (P-1.2), dan pengunduran diri (P-1.3). Hanya P-1.2 yang menulis status KUOTA_PENUH ke D3.

Bacaannya: P-3 dipilih untuk level 2 karena memuat aturan paling rumit. P-3.3 menggabungkan jumlah HADIR dari P-3.1 dan nilai dari P-3.2; hasilnya baru final setelah P-3.4 menerima pengesahan Pengurus inti.

Pemeriksaan balancing: semua aliran di DFD konteks muncul lagi di level 1 dengan nama yang sama (contoh: “Informasi kuota” keluar dari P-1, “Rekap evaluasi kelulusan” keluar dari P-3). Aliran masuk dan keluar P-1 dan P-3 di level 1 juga muncul utuh di level 2 masing-masing. Tidak ada aliran yang muncul atau hilang.

## 4.4 ERD

Bacaannya: sembilan entitas, dipecah dua gambar. PENDAFTARAN (E-05) menjadi pusat: presensi, evaluasi, dan surat semuanya menempel pada pendaftaran, bukan langsung pada peserta, karena satu peserta bisa mengikuti beberapa kelas. Satu pendaftaran punya paling banyak 10 presensi (satu per sesi, dijaga kunci unik pendaftaran_id + sesi_id), satu evaluasi, dan satu surat. Tipe dan batasan setiap atribut ada di kamus data (Lampiran L2).

NIK disimpan dalam tiga kolom: nik_enkripsi (NIK asli yang dikunci, hanya dibuka server untuk halaman detail Selektor), nik_hash (sidik jari NIK untuk mencegah NIK kembar tanpa menyimpan NIK mentah), dan nik_samaran (contoh 3302xxxxxxxx0012, untuk antrean dan laporan).

## 4.5 Spesifikasi proses (PSPEC)

Tiga proses dengan aturan bisnis paling penting diberi PSPEC. Aturan pemeriksaan pendaftaran (P-1.1) sudah dirinci di REQ-D03 dan REQ-D04.

PSPEC P-1.2: Verifikasi dan Kunci Kuota (REQ-F02, REQ-D01, REQ-D05, REQ-F10)

| Bagian | Isi |
| --- | --- |
| PROCESS | P-1.2 Verifikasi dan Kunci Kuota |
| INPUT | Keputusan Setujui/Tolak dan alasan dari Selektor; pendaftaran DIAJUKAN dari D2; kuota dan status kelas dari D3 |
| OUTPUT | Status pendaftaran di D2; status KUOTA_PENUH di D3; antrean pendaftar ke Selektor; status dan alasan ke Pemuda; informasi kuota ke Pengurus inti; audit di D7 |
| PROCESS LOGIC | 1. Tampilkan DIAJUKAN urut created_at naik, NIK tersamar. 2. Bila Tolak: wajibkan alasan, ubah ke DITOLAK, catat pelaku, waktu, audit. 3. Bila Setujui: buka transaksi dan kunci baris kelas (SELECT ... FOR UPDATE). 4. Hitung DISETUJUI; bila masih di bawah kuota, ubah ke DISETUJUI. 5. Bila jumlah kini sama dengan kuota: kelas menjadi KUOTA_PENUH, semua DIAJUKAN lain menjadi DITOLAK dengan alasan “Kuota kelas telah terpenuhi (30 peserta)”, pelaku audit SISTEM. 6. Tutup transaksi. 7. Tampilkan peringatan bila DISETUJUI kurang dari 20. |
| BUSINESS RULES | Maksimal 30 DISETUJUI; tidak ada daftar cadangan; daftar duluan tidak otomatis diterima; semua keputusan diaudit |
| ERROR HANDLING | Kuota penuh: 409 “Kuota kelas telah terpenuhi” · Tolak tanpa alasan: 422 “Alasan penolakan wajib diisi” · sudah diputuskan: 409 · bukan Selektor: 403 |

PSPEC P-2: Catat Presensi (REQ-F03, REQ-N01, REQ-N02, REQ-N03)

| Bagian | Isi |
| --- | --- |
| PROCESS | P-2 Catat Presensi (offline-first, artinya data disimpan di HP dulu lalu dikirim saat ada sinyal) |
| INPUT | Status HADIR/IZIN/ALFA per peserta per sesi dari Instruktur; peserta DISETUJUI dari D2; jadwal sesi dari D3 |
| OUTPUT | Catatan presensi di D4; daftar peserta dan jadwal ke Instruktur; riwayat presensi ke Pemuda; audit koreksi di D7 |
| PROCESS LOGIC | 1. Saat online, simpan daftar peserta (nama saja) dan jadwal di IndexedDB (penyimpanan di peramban HP). 2. Instruktur memilih sesi lalu status tiap peserta. 3. Buat sync_key unik per peserta per sesi. 4. Simpan di HP dengan tanda “belum terkirim”. 5. Saat sinyal ada atau tombol Sinkronkan ditekan, kirim satu paket ke server. 6. Server memeriksa Instruktur mengampu kelas itu. 7. sync_key yang sudah ada dilewati; pasangan pendaftaran-sesi yang sudah ada dengan kunci lain diperlakukan sebagai koreksi dan dicatat di audit. 8. Setelah server menjawab sukses, tandai “terkirim”. |
| BUSINESS RULES | Satu catatan per peserta per sesi; hanya HADIR dihitung untuk kelulusan; HP tidak menyimpan NIK; target 30 presensi terkirim ≤5 detik tanpa dobel |
| ERROR HANDLING | Offline: simpan di HP dan tampilkan jumlah belum terkirim · kirim gagal: antrean tetap, coba lagi · sesi login habis: data di HP aman, minta login ulang · peserta bukan kelas itu: item ditolak dan dilaporkan |

PSPEC P-3.3: Tentukan Status Kelulusan (REQ-D02)

| Bagian | Isi |
| --- | --- |
| PROCESS | P-3.3 Tentukan Status Kelulusan |
| INPUT | Jumlah HADIR dan kelengkapan 10 sesi dari P-3.1; nilai praktik dari P-3.2 |
| OUTPUT | status_kelulusan di D5; rekap evaluasi kelulusan ke Pengurus inti |
| PROCESS LOGIC | Mengikuti tabel keputusan di bawah. Hasil baru final setelah disahkan di P-3.4. |
| BUSINESS RULES | Dua syarat kumulatif; 74,99 tidak lulus (tanpa pembulatan); tidak ada ujian ulang; hanya LULUS yang sudah sah mendapat surat |
| ERROR HANDLING | Nilai di luar 0–100 ditolak saat diinput (P-3.2) · mengesahkan saat BELUM_DAPAT_DIEVALUASI ditolak: “Presensi 10 sesi atau nilai belum lengkap” |

| 10 sesi sudah diterima server | Nilai ada | HADIR ≥ 8 | Nilai ≥ 75,00 | Status |
| --- | --- | --- | --- | --- |
| Tidak | Abaikan | Abaikan | Abaikan | BELUM_DAPAT_DIEVALUASI |
| Ya | Tidak | Abaikan | Abaikan | BELUM_DAPAT_DIEVALUASI |
| Ya | Ya | Ya | Ya | LULUS |
| Ya | Ya | Ya | Tidak | TIDAK_LULUS |
| Ya | Ya | Tidak | Ya | TIDAK_LULUS |
| Ya | Ya | Tidak | Tidak | TIDAK_LULUS |

## 4.6 Silang-periksa antarmodel

Tiga pasangan yang diwajibkan sudah cocok. Pemeriksaan ini menemukan dan memperbaiki 13 ketidakcocokan di draf awal, antara lain arah antrean dan keputusan Selektor yang terbalik di DFD, pembukaan kelas tanpa proses (kini P-5 dan REQ-F11), status kelulusan yang disimpan di data peserta (kini di D5), akun staf tanpa penyimpanan (kini D8), dan TC-002 yang menyebut Instruktur sebagai pengesah (kini Pengurus inti).

| Penyimpanan DFD | Entitas ERD | Ditulis oleh | Dibaca oleh |
| --- | --- | --- | --- |
| D1 Data Peserta | E-02 PESERTA | P-1.1 | P-1.1, P-4 |
| D2 Data Pendaftaran | E-05 PENDAFTARAN | P-1.1, P-1.2, P-1.3 | P-1.2, P-1.3, P-2, P-3.1, P-4 |
| D3 Data Kelas dan Sesi | E-03 KELAS_PELATIHAN, E-04 SESI_PELATIHAN | P-5, P-1.2 | P-1.1, P-1.2, P-2, P-4 |
| D4 Data Presensi | E-06 PRESENSI | P-2 | P-3.1, P-4 |
| D5 Data Evaluasi | E-07 EVALUASI_PRAKTIK | P-3.2, P-3.3, P-3.4 | P-3.4, P-4 |
| D6 Data Surat | E-08 SURAT_HASIL | P-4 | Unduhan surat oleh Pemuda (UC-08) |
| D7 Jejak Audit | E-09 AUDIT_LOG | Semua proses yang mengubah data | Pengurus inti |
| D8 Data Pengguna Staf | E-01 PENGGUNA | Pengelolaan akun (di luar alur utama) | P-5, penjaga akses |

| Entitas luar DFD | Aktor use case | Stakeholder P05 |
| --- | --- | --- |
| Pemuda | Pemuda | SH-01 |
| Instruktur | Instruktur | SH-02 |
| Pengurus inti | Pengurus inti | SH-03 |
| Selektor | Selektor | SH-04 |

| PSPEC | Proses DFD | Tingkat |
| --- | --- | --- |
| P-1.2 | P-1.2 Verifikasi dan Kunci Kuota | Level 2 P-1 |
| P-2 | P-2 Catat Presensi | Level 1 |
| P-3.3 | P-3.3 Tentukan Status Kelulusan | Level 2 P-3 |

REQ-F09 (profil penyelenggara, Could) disimpan sebagai pengaturan server, sehingga tidak punya penyimpanan DFD atau entitas ERD sendiri.

# BAB 5 Desain Konseptual

DayaMuda dirancang sebagai satu aplikasi web klien-server (monolit) dengan Node.js dan Express di server, MariaDB sebagai basis data, dan PWA di peramban. PWA (Progressive Web App) adalah situs web yang bisa disimpan di HP dan tetap terbuka saat tidak ada sinyal.

## 5.1 Arsitektur

Bacaannya: tiga lapisan bertumpuk. Hanya lapisan aplikasi yang boleh menyentuh basis data, dan kunci rahasia tidak pernah sampai ke peramban.

Alasan pemilihan:

Presensi harus tetap jalan tanpa sinyal di daerah 3T (REQ-N02). Service Worker menyimpan berkas aplikasi dan IndexedDB menyimpan antrean presensi di HP, jadi Instruktur tidak bergantung pada koneksi saat kelas berjalan.

Kuota tidak boleh tembus 30 walau dua Selektor menekan Setujui bersamaan (REQ-D01). Satu server dengan satu basis data relasional membuat penguncian baris dan transaksi cukup ditangani MariaDB, tanpa koordinasi antarlayanan.

NIK harus terlindung (REQ-N01). NIK utuh hanya didekripsi di server; peramban dan HP Instruktur hanya menerima nama dan NIK samaran.

Tim berisi empat mahasiswa semester 3. Satu aplikasi lebih mudah dibangun, diuji, dan dipasang daripada microservices (banyak layanan kecil yang saling memanggil), yang menurut Bab 07 menambah kerumitan tanpa manfaat untuk proyek sebesar ini.

Halaman dibuat ringan tanpa kerangka antarmuka besar agar memenuhi target muat ≤5 detik di jaringan lambat (REQ-N04).

## 5.2 Wireframe tiga layar utama

Bacaannya: Selektor melihat sisa kuota di atas, lalu memeriksa pendaftar dari yang paling awal. Tombol Tolak selalu membuka isian alasan.

Bacaannya: Instruktur bisa mengisi presensi walau offline; pita kuning menunjukkan berapa data yang masih tertahan di HP. Tombol Sinkronkan aman ditekan berulang kali.

Bacaannya: sistem menghitung status, tetapi tombol Sahkan baru aktif bila data 10 sesi dan semua nilai lengkap. Surat baru bisa diterbitkan setelah hasil disahkan.

## 5.3 Matriks peran dan hak akses

Keterangan: Lihat = boleh melihat; Ubah = boleh membuat atau mengubah; Tidak = tidak boleh.

| Peran | UC-02 Pendaftaran | UC-03 Keputusan seleksi | NIK utuh | UC-04 Kelas dan jadwal | UC-05 Presensi | UC-06 Nilai | UC-07 Pengesahan | UC-08 Surat | UC-09 Laporan | Jejak audit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Pemuda | Ubah (milik sendiri) | Lihat (milik sendiri) | Tidak | Lihat (kelas dibuka) | Lihat (milik sendiri) | Lihat (milik sendiri) | Lihat (hasil sendiri) | Lihat (milik sendiri) | Tidak | Tidak |
| Selektor | Ubah (membantu) | Ubah | Lihat (halaman detail saja) | Lihat | Tidak | Tidak | Tidak | Tidak | Tidak | Tidak |
| Instruktur | Tidak | Tidak | Tidak | Lihat (kelas yang diampu) | Ubah (kelas yang diampu) | Ubah (sebelum disahkan) | Lihat | Tidak | Tidak | Tidak |
| Pengurus inti | Lihat (ringkasan) | Lihat | Tidak | Ubah | Lihat | Lihat | Ubah | Lihat | Lihat | Lihat |

## 5.4 Empat keputusan keamanan

| Hal (Bab 07) | Keputusan | Asal |
| --- | --- | --- |
| Autentikasi dan otorisasi | Staf masuk dengan nama pengguna dan sandi; pemuda dengan kode peserta dan PIN. Sesi disimpan di cookie HttpOnly, Secure, SameSite=Strict, sehingga tidak bisa dibaca JavaScript. Server memeriksa peran di setiap permintaan, dan memeriksa bahwa data yang diminta Pemuda memang miliknya. Pemeriksaan pemilik ini mencegah IDOR, yaitu mengintip data orang lain hanya dengan mengganti nomor di alamat. | REQ-N01, REQ-F06 |
| Kebijakan sandi dan pembatasan laju | Sandi staf dan PIN disimpan sebagai hash Argon2id (sandi yang diacak satu arah sehingga tidak bisa dikembalikan ke aslinya). Login dikunci setelah 5 kali gagal dalam 15 menit. Pendaftaran publik dibatasi 3 pengajuan per 10 menit per alamat IP, kecuali Selektor yang login. | REQ-N01, REQ-F01, REQ-F05 |
| Perlindungan dari serangan umum | Semua query memakai parameter, bukan teks yang disambung, untuk mencegah SQL injection (menyisipkan perintah basis data lewat isian formulir). Semua isian diperiksa ulang di server dan ditampilkan dengan aman untuk mencegah XSS (menyisipkan skrip ke halaman). SameSite=Strict menahan permintaan palsu dari situs lain. Pesan galat tidak memuat NIK. | REQ-N01, REQ-D04 |
| Penyimpanan rahasia | Kunci enkripsi NIK, kunci HMAC, dan sandi basis data disimpan di berkas .env di server dan tidak diunggah ke repositori. NIK disimpan terenkripsi. Akun basis data aplikasi hanya boleh menambah dan membaca tabel audit, tidak boleh mengubah atau menghapus. | REQ-N01, REQ-D05 |

## 5.5 Spesifikasi teknis: tiga endpoint API

Semua endpoint memakai JSON. Endpoint yang perlu login membaca cookie sesi; tidak ada header Authorization: Bearer.

API 1: POST /api/v1/pendaftaran · UC-02 / P-1.1 · REQ-F01, REQ-F05, REQ-D03, REQ-D04 · Akses: publik; cookie Selektor bila dibantu

| { "kelas_id": 1, "nama": "Budi Santoso", "nik": "3302122810050012", "tanggal_lahir": "2005-10-28",<br>"jenis_kelamin": "L", "dusun_rw": "Dusun II / RW 02", "no_wa": "081234567890",<br>"pin": "604281", "persetujuan_data": true } |
| --- |

Jawaban sukses 201: { "status": "success", "data": { "pendaftaran_id": 101, "status_pendaftaran": "DIAJUKAN", "created_at": "2026-10-28T13:45:00.000Z", "kode_peserta": "DM-7K3Q9P" } }

Jawaban galat: 400 ERR_INVALID_NIK (NIK tidak 16 angka atau tidak cocok tanggal lahir) · 400 ERR_AGE_OUT_OF_RANGE · 409 ERR_DUPLICATE_REGISTRATION · 409 ERR_CLASS_NOT_OPEN · 422 ERR_DATA_CONSENT_REQUIRED · 429 ERR_TOO_MANY_REQUESTS. Contoh NIK dan PIN hanya data contoh.

API 2: PATCH /api/v1/seleksi/{pendaftaran_id} · UC-03 / P-1.2 · REQ-F02, REQ-D01, REQ-D05 · Akses: Selektor

| { "keputusan": "TOLAK", "alasan_penolakan": "Domisili di luar wilayah desa yang dilayani" } |
| --- |

Jawaban sukses 200: { "status": "success", "data": { "pendaftaran_id": 101, "status_pendaftaran": "DITOLAK", "kuota_disetujui": 24, "diputuskan_pada": "2026-10-28T14:10:00.000Z" } }

Jawaban galat: 403 ERR_FORBIDDEN_ROLE · 409 ERR_QUOTA_FULL · 409 ERR_ALREADY_DECIDED · 422 ERR_REASON_MANDATORY. Saat persetujuan ke-30 berhasil, sisa antrean ditolak dalam transaksi yang sama.

API 3: POST /api/v1/presensi/batch-sync · UC-05 / P-2 · REQ-F03, REQ-N01, REQ-N02 · Akses: Instruktur

| { "kelas_id": 1, "sesi_id": 8, "presensi_items": [<br>{ "pendaftaran_id": 101, "status_hadir": "HADIR", "sync_key": "K1-S8-P101-7f3a9c", "dicatat_pada": "2026-10-30T09:30:00.000Z" },<br>{ "pendaftaran_id": 102, "status_hadir": "IZIN", "sync_key": "K1-S8-P102-b21e04", "dicatat_pada": "2026-10-30T09:30:00.000Z" } ] } |
| --- |

Jawaban sukses 200: { "status": "success", "data": { "total_diterima": 2, "berhasil_disimpan": 2, "duplikat_dilewati": 0, "ditolak": [] } }

Jawaban galat: 400 ERR_INVALID_BATCH_PAYLOAD · 401 ERR_UNAUTHORIZED_SESSION · 403 ERR_NOT_CLASS_INSTRUCTOR. Item yang tidak cocok dengan kelas masuk daftar ditolak; data di HP baru dihapus setelah server menjawab sukses.

# BAB 9 Matriks Ketertelusuran (versi pertama)

Semua 21 kebutuhan punya asal dan muncul di use case, proses DFD, serta entitas ERD. Kolom kelas/sequence (G2), kasus uji lengkap (G3), dan status aplikasi diisi di gate berikutnya; tanda — berarti belum waktunya diisi.

| REQ | Asal (KD/SH) | Prioritas | UC | Proses DFD | Entitas | Kelas/Sequence | Kasus uji | Status di aplikasi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| REQ-F01 | KD-10, KD-19, SH-01 | Must | UC-02 | P-1.1 | E-02, E-05 | — | — | — |
| REQ-F02 | KD-02, KD-11, SH-04 | Must | UC-03 | P-1.2 | E-05 | — | TC-001 | — |
| REQ-F03 | KD-15, SH-02 | Must | UC-05 | P-2 | E-06 | — | TC-003 | — |
| REQ-F04 | KD-07, KD-15, SH-02 | Must | UC-06 | P-3.2 | E-07 | — | TC-002 | — |
| REQ-F05 | KD-16, KD-17, SH-04 | Should | UC-02 | P-1.1 | E-05, E-01 | — | — | — |
| REQ-F06 | KD-02, KD-11, SH-01 | Should | UC-01, UC-08 | P-1.2, P-2, P-3.4 | E-02, E-05 | — | — | — |
| REQ-F07 | KD-13, KD-14, SH-03, SH-05 | Should | UC-09 | P-4 | E-05, E-06, E-07 | — | — | — |
| REQ-F08 | KD-22, SH-01 | Could | UC-10 | P-1.3 | E-05 | — | — | — |
| REQ-F09 | KD-01 | Could | UC-04 | P-5 (pengaturan) | — (berkas pengaturan) | — | — | — |
| REQ-F10 | KD-03 | Could | UC-09 | P-1.2 | E-03, E-05 | — | — | — |
| REQ-F11 | KD-03, KD-07, KD-21, SH-03 | Should | UC-04 | P-5 | E-03, E-04, E-01 | — | — | — |
| REQ-D01 | KD-03 | Must | UC-03 | P-1.2 | E-03, E-05 | — | TC-001 | — |
| REQ-D02 | KD-07 | Must | UC-07 | P-3.1, P-3.3, P-3.4 | E-06, E-07 | — | TC-002 | — |
| REQ-D03 | KD-08 | Must | UC-02 | P-1.1 | E-02 | — | TC-004 | — |
| REQ-D04 | KD-09 | Must | UC-02 | P-1.1 | E-02 | — | — | — |
| REQ-D05 | KD-06 | Must | UC-03, UC-07 | Semua proses ke D7 | E-09 | — | TC-002 | — |
| REQ-D06 | KD-04, KD-21 | Must | UC-08 | P-4 | E-08, E-04 | — | — | — |
| REQ-N01 | KD-05, KD-12 | Must | UC-01 | Semua proses | E-02, E-01 | — | TC-005 | — |
| REQ-N02 | KD-16, KD-18, SH-02 | Must | UC-05 | P-2 | E-06 | — | TC-003 | — |
| REQ-N03 | KD-20, SH-01, SH-02 | Should | UC-02, UC-05 | P-1.1, P-2 | — | — | — | — |
| REQ-N04 | KD-16, SH-01 | Should | UC-02, UC-05 | P-1.1, P-2 | — | — | — | — |

Lubang yang masih terbuka: REQ-D04 dan REQ-D06 (Must) belum punya kasus uji; keduanya wajib diberi kasus uji di G3.

# BAB 10 Deklarasi AI

| Bagian | Alat | Untuk apa | Yang diverifikasi dan diubah |
| --- | --- | --- | --- |
| Draf langkah ganjil (kebutuhan, use case, DFD, PSPEC, arsitektur) | Claude dan ChatGPT | Merapikan ulang format Bahasa PSPEC dan alur sistem DFD | Usulan AI agar Pemetaan bahasa lebih ringkas oleh Claude dan merapikan alur lebih kerucut oleh ChatGPT dirubah menjadi alur PSPEC lebih ringkas dan alur DFD lebih mengerucut sesuai dengan arahan dokumen panduan proyek. |
| Draf langkah genap (validasi, ERD, keamanan, API, wireframe) | Claude, ChatGPT, Gemini | Diskusi dan draf awal | Usulan AI agar NIK disinkronkan ke Dukcapil ditolak: butuh perjanjian resmi dan di luar lingkup; diganti pemeriksaan NIK sederhana sesuai arahan dosen |
| Sinkronisasi langkah 1–12 | ChatGPT, Claude | Menyamakan nomor REQ, KD, status, dan API antarlangkah | Tabel pemetaan nomor KD v1 di keluaran ChatGPT dikoreksi setelah dicek ke PDF P05 v1 (KD-13, KD-18, KD-19, KD-20 salah atau hilang); dokumen yang masih ditulis untuk dua kemungkinan (v1 dan v2) disederhanakan ke v2 |
| Penyusunan akhir Bab 0, 3, 4, 5, 9, 10 dan diagram | Claude | Menyusun ulang per bab, menulis templat kebutuhan, membuat berkas sumber diagram draw.io, memeriksa konsistensi | Diagram DFD hasil tata letak otomatis Mermaid ditolak karena garisnya bertumpuk dan tidak terbaca di A4; digambar ulang per baris proses. Sumber baseline metrik dibuka langsung, bukan dari ringkasan pencarian. Seluruh isi diperiksa ulang oleh Saskia Nur Anisa dan Juan Richard |

# LAMPIRAN

## L1 Rincian perubahan P05 v1 ke P05 v2

Tabel ini memungkinkan G1 dibaca dengan berkas P05 v1 yang sudah dikumpulkan. Kolom kiri adalah nomor di P05 v1; kolom kedua nomor yang dipakai di G1.

| P05 v1 | P05 v2 (dipakai G1) | Isi temuan | Perubahan |
| --- | --- | --- | --- |
| KD-01 s.d. KD-09 | KD-01 s.d. KD-09 | Aturan bisnis dan regulasi | Nomor tetap; dasar KD-03, KD-07, KD-08, KD-09 diperbaiki (tabel terakhir L1) |
| KD-10 | KD-10 | Data pendaftaran masuk dari banyak kanal | Bukti log chat dan angka "rekap 3–5 hari" dihapus; diganti jawaban wawancara |
| KD-11 | KD-15 | Presensi di kertas | Bukti "observasi fisik, kertas kotor oli" dihapus; ditandai asumsi [A] |
| KD-12 | KD-15 | Rekap nilai dan kelulusan manual | Digabung dengan presensi; ditandai asumsi [A] |
| KD-13 | KD-19 | Surat diketik ulang satu per satu | Bukti "arsip Word, cetak ulang 2–3 kali" dihapus; menjadi celah alur data sampai surat |
| KD-14 | KD-16, KD-18 | Internet di lokasi pelatihan terbatas | Bukti "uji konektivitas di bengkel" dihapus; diganti jawaban wawancara |
| KD-15 | KD-17 | Celah pendaftaran dibantu panitia | Nomor berubah |
| KD-16 | KD-18 | Celah presensi offline | Nomor berubah |
| KD-17 | KD-19 | Celah satu alur kuota, presensi, kelulusan | Nomor berubah |
| KD-18 (hanya disebut di glosarium) | KD-04 | Surat bukan sertifikat kompetensi BNSP | Digabung ke KD-04 |
| KD-19 (hanya disebut di glosarium) | KD-21 | Jam pelatihan (JP) dibanding jumlah sesi | Ditulis lengkap; dasar Permenaker 6/2025 Ps 28 ayat (3)–(4) |
| KD-20 (hanya disebut di glosarium) | KD-22 | Tanpa daftar cadangan | Ditulis lengkap; dasar Permenaker 6/2025 Format 3B |
| SH-01 s.d. SH-06 | SH-01 s.d. SH-07 | Stakeholder | Ditambah SH-07 RT/RW dan tokoh masyarakat |

Temuan baru di P05 v2 yang tidak ada di v1, semuanya dari wawancara Ketua dan Sekretaris Karang Taruna:

| Kode | Temuan | Dipakai di G1 |
| --- | --- | --- |
| KD-11 | Kriteria seleksi ditentukan saat itu dan tidak diumumkan, sehingga yang ditolak tidak tahu alasannya | REQ-F02, REQ-F06 |
| KD-12 | Grup WA dan HP pribadi menjadi arsip data, termasuk foto KTP/KK | REQ-N01 |
| KD-13 | Pekerjaan menumpuk di satu orang dan informasi sering terlambat | REQ-F07 |
| KD-14 | LPJ disusun dari catatan yang tersebar | REQ-F07 |
| KD-20 | Istilah resmi (kejuruan, JP, asesmen) tidak dipakai narasumber | REQ-N03 |

Perubahan isi pada bagian yang nomornya tetap:

| Bagian | P05 v1 (dikumpulkan) | P05 v2 (patokan G1) |
| --- | --- | --- |
| KD-03 kuota | Dasar: Permendesa 5/2024 "minimal 20" | Dasar: rasio 1 instruktur : 30 peserta, Permenaker 6/2025 Ps 14 ayat (2) huruf a; Permendesa hanya acuan |
| KD-07 kelulusan | Dua syarat saja | Ditambah status "Belum dapat dievaluasi", pengesahan Pengurus inti, dan catatan sengaja berbeda dari Permenaker (tanpa ujian ulang) |
| KD-08 usia | Dasar: KUHPerdata Ps 330, padahal pasal itu menyebut 21 tahun | Dasar: menghindari data anak, UU 27/2022 Ps 25 ayat (2); Permenaker 6/2025 Ps 24 |
| KD-09 NIK | NIK dianggap bukti domisili | NIK hanya menunjukkan kecamatan; digit 7–12 dicocokkan dengan tanggal lahir; domisili dicek Selektor |
| Glosarium | Pasal salah (PBK Ps 1 angka 3, BLKK Ps 1 angka 11, JP Ps 14 ayat (5)) dan sumber yang tidak ditemukan | PBK Ps 1 angka 7, JP Ps 28 ayat (4); istilah BLKK dihapus |
| Proses berjalan (Aspek C) | Bukti log chat, observasi absen, arsip Word, uji sinyal, angka durasi | Dihapus; tiap langkah ditandai [W] wawancara atau [A] asumsi |
| Stakeholder (Aspek D) | Spesifikasi HP ditulis sebagai fakta | Ditandai asumsi; ditambah SH-07 |

## L2 Kamus data

Semua kunci utama memakai BIGINT AUTO_INCREMENT. Waktu disimpan sebagai waktu server.

### E-01 PENGGUNA (akun staf)

| Atribut | Tipe | Batasan | Keterangan |
| --- | --- | --- | --- |
| pengguna_id | BIGINT | PK | ID staf |
| nama | VARCHAR(100) | NOT NULL | Nama staf |
| username | VARCHAR(60) | NOT NULL, UNIQUE | Nama masuk |
| password_hash | VARCHAR(255) | NOT NULL | Hash Argon2id |
| peran | ENUM | SELEKTOR, INSTRUKTUR, PENGURUS | Dasar hak akses |
| aktif | BOOLEAN | NOT NULL, bawaan TRUE | Akun bisa dinonaktifkan |
| dibuat_pada | DATETIME | NOT NULL | Waktu dibuat |

### E-02 PESERTA

| Atribut | Tipe | Batasan | Keterangan |
| --- | --- | --- | --- |
| peserta_id | BIGINT | PK | ID peserta |
| kode_peserta | CHAR(9) | NOT NULL, UNIQUE | Kode login acak, contoh DM-7K3Q9P |
| pin_hash | VARCHAR(255) | NOT NULL | Hash Argon2id dari PIN 6 digit |
| nama | VARCHAR(100) | NOT NULL | Nama lengkap |
| nik_enkripsi | VARBINARY(64) | NOT NULL | NIK terenkripsi |
| nik_hash | CHAR(64) | NOT NULL, UNIQUE | HMAC-SHA256 berkunci, pencegah NIK kembar |
| nik_samaran | CHAR(16) | NOT NULL | Contoh 3302xxxxxxxx0012 |
| jenis_kelamin | ENUM | L, P | Untuk pemeriksaan digit 7–8 NIK |
| tanggal_lahir | DATE | NOT NULL | Acuan hitung usia |
| dusun_rw | VARCHAR(50) | NOT NULL | Dipilih dari daftar dusun/RW desa |
| no_wa | VARCHAR(20) | NOT NULL | Teks agar angka 0 di depan tidak hilang |
| persetujuan_data_pada | DATETIME | NOT NULL | Waktu persetujuan pemakaian data |
| dibuat_pada | DATETIME | NOT NULL | Waktu dibuat |

### E-03 KELAS_PELATIHAN

| Atribut | Tipe | Batasan | Keterangan |
| --- | --- | --- | --- |
| kelas_id | BIGINT | PK | ID kelas |
| nama_kelas | VARCHAR(120) | NOT NULL | Nama kelas |
| jenis_keterampilan | VARCHAR(100) | NOT NULL | Label layar "Jenis Keterampilan" |
| tanggal_mulai | DATE | NOT NULL | Tanggal mulai |
| tanggal_selesai | DATE | NOT NULL, ≥ tanggal_mulai | Tanggal selesai |
| kuota_maks | TINYINT | NOT NULL, 1–30, bawaan 30 | Batas peserta disetujui |
| instruktur_id | BIGINT | FK ke PENGGUNA, NOT NULL | Harus berperan INSTRUKTUR |
| status_kelas | ENUM | DRAF, DIBUKA, KUOTA_PENUH, BERJALAN, SELESAI | Status kelas |
| dibuat_pada | DATETIME | NOT NULL | Waktu dibuat |

### E-04 SESI_PELATIHAN

| Atribut | Tipe | Batasan | Keterangan |
| --- | --- | --- | --- |
| sesi_id | BIGINT | PK | ID sesi |
| kelas_id | BIGINT | FK ke KELAS_PELATIHAN, NOT NULL | Kelas pemilik |
| nomor_sesi | TINYINT | 1–10, UNIQUE bersama kelas_id | Urutan sesi |
| waktu_mulai | DATETIME | NOT NULL | Jadwal mulai |
| waktu_selesai | DATETIME | NOT NULL, setelah waktu_mulai | Jadwal selesai |
| durasi_jp | TINYINT | NOT NULL, 1–10 | Jam pelatihan sesi ini |
| keterangan | VARCHAR(255) | NULL | Catatan |

### E-05 PENDAFTARAN

| Atribut | Tipe | Batasan | Keterangan |
| --- | --- | --- | --- |
| pendaftaran_id | BIGINT | PK | ID pendaftaran |
| peserta_id | BIGINT | FK ke PESERTA, NOT NULL | Pendaftar |
| kelas_id | BIGINT | FK ke KELAS_PELATIHAN, NOT NULL; UNIQUE bersama peserta_id | Satu pendaftaran per kelas |
| created_at | DATETIME(3) | NOT NULL | Dasar urutan antrean |
| status_pendaftaran | ENUM | DIAJUKAN, DISETUJUI, DITOLAK, MENGUNDURKAN_DIRI | Bawaan DIAJUKAN |
| didaftarkan_oleh | BIGINT | FK ke PENGGUNA, NULL | Terisi bila dibantu Selektor |
| diputuskan_oleh | BIGINT | FK ke PENGGUNA, NULL | Kosong bila ditolak otomatis oleh sistem |
| diputuskan_pada | DATETIME | NULL | Waktu keputusan |
| alasan_penolakan | VARCHAR(255) | Wajib bila DITOLAK | Ditampilkan ke pendaftar |

### E-06 PRESENSI

| Atribut | Tipe | Batasan | Keterangan |
| --- | --- | --- | --- |
| presensi_id | BIGINT | PK | ID presensi |
| pendaftaran_id | BIGINT | FK ke PENDAFTARAN, NOT NULL; UNIQUE bersama sesi_id | Satu catatan per peserta per sesi |
| sesi_id | BIGINT | FK ke SESI_PELATIHAN, NOT NULL | Harus satu kelas dengan pendaftaran |
| status_hadir | ENUM | HADIR, IZIN, ALFA | Hanya HADIR dihitung |
| dicatat_oleh | BIGINT | FK ke PENGGUNA, NOT NULL | Instruktur |
| dicatat_pada | DATETIME | NOT NULL | Waktu dicatat di HP |
| sync_key | VARCHAR(100) | NOT NULL, UNIQUE | Pencegah data dobel saat sinkron |

### E-07 EVALUASI_PRAKTIK

| Atribut | Tipe | Batasan | Keterangan |
| --- | --- | --- | --- |
| evaluasi_id | BIGINT | PK | ID evaluasi |
| pendaftaran_id | BIGINT | FK ke PENDAFTARAN, NOT NULL, UNIQUE | Satu evaluasi per pendaftaran |
| instruktur_id | BIGINT | FK ke PENGGUNA, NOT NULL | Penilai |
| nilai_praktik | DECIMAL(5,2) | 0,00–100,00, NULL bila belum diisi | Tidak dibulatkan |
| dinilai_pada | DATETIME | NULL | Waktu nilai diisi |
| status_kelulusan | ENUM | BELUM_DAPAT_DIEVALUASI, LULUS, TIDAK_LULUS | Hasil hitung P-3.3 |
| disahkan_oleh | BIGINT | FK ke PENGGUNA, NULL | Pengurus inti; NULL = belum sah |
| disahkan_pada | DATETIME | NULL | Setelah sah, nilai dan status dikunci |
| catatan | VARCHAR(500) | NULL | Catatan penilai atau pengesah |

### E-08 SURAT_HASIL

| Atribut | Tipe | Batasan | Keterangan |
| --- | --- | --- | --- |
| surat_id | BIGINT | PK | ID surat |
| pendaftaran_id | BIGINT | FK ke PENDAFTARAN, NOT NULL, UNIQUE | Hanya LULUS yang sah |
| nomor_registrasi | VARCHAR(40) | NOT NULL, UNIQUE | Contoh SKHP/DM/2026/0001 |
| tanggal_terbit | DATE | NOT NULL | Tanggal terbit |
| total_jp | SMALLINT | NOT NULL | Jumlah durasi_jp 10 sesi |
| lokasi_file_pdf | VARCHAR(255) | NOT NULL | Lokasi berkas PDF |
| status_surat | ENUM | TERBIT, DIBATALKAN | Status surat |

### E-09 AUDIT_LOG

| Atribut | Tipe | Batasan | Keterangan |
| --- | --- | --- | --- |
| audit_id | BIGINT | PK | ID catatan |
| aktor | ENUM | STAF, PESERTA, SISTEM | Jenis pelaku |
| pengguna_id | BIGINT | FK ke PENGGUNA, NULL | Terisi untuk aksi staf |
| entitas | VARCHAR(30) | NOT NULL | Contoh PENDAFTARAN, PRESENSI |
| entitas_id | BIGINT | NOT NULL | ID data yang berubah |
| aksi | VARCHAR(50) | NOT NULL | Contoh SETUJUI, TOLAK_OTOMATIS, SAHKAN |
| nilai_sebelum | VARCHAR(100) | NULL | Tanpa NIK utuh |
| nilai_sesudah | VARCHAR(100) | NULL | Tanpa NIK utuh |
| alasan | VARCHAR(255) | NULL | Wajib untuk penolakan dan koreksi |
| waktu_aksi | DATETIME | NOT NULL | Waktu server |

Akun aplikasi hanya diberi hak INSERT dan SELECT pada AUDIT_LOG.

## L3 Berkas sumber diagram

Semua diagram dibuat sebagai berkas .drawio (bisa dibuka dan diubah di diagrams.net) dan disimpan di folder diagram/ repositori: https://github.com/dhinieokk/Diagram_Fix/tree/main/diagram.

| Gambar | Berkas sumber |
| --- | --- |
| 4.1 Use case | usecase-dayamuda.drawio |
| 4.2 Flow Map as-is | flowmap-as-is.drawio |
| 4.3 Flow Map to-be | flowmap-to-be.drawio |
| 4.4 DFD konteks | dfd-0-konteks.drawio |
| 4.5a, 4.5b DFD level 1 | dfd-1-level1-a.drawio, dfd-1-level1-b.drawio |
| 4.6 DFD level 2 P-1 | dfd-2-level2-p1.drawio |
| 4.7 DFD level 2 P-3 | dfd-2-level2-p3.drawio |
| 4.8a, 4.8b ERD | erd-1-pendaftaran.drawio, erd-2-pelaksanaan.drawio |
| 5.1 Arsitektur | arsitektur-dayamuda.drawio |
| 5.2–5.4 Wireframe | wireframe-1-antrean.drawio, wireframe-2-presensi.drawio, wireframe-3-evaluasi.drawio |
