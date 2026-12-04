Rancang wireframe/UI sesuai clendly design system untuk aplikasi web "DayaMuda", sistem pencatatan pelatihan keterampilan pemuda desa (pendaftaran, presensi, evaluasi, surat hasil). Buat 3 layar utama + 1 layar login, dengan bahasa antarmuka Bahasa Indonesia.


LAYAR 1 — Antrean dan verifikasi pendaftaran (pengguna: Selektor, desktop)
- Kartu hero: progres kuota "x / 30 peserta disetujui" dengan grafik pendaftaran per hari.
- Daftar antrean diurutkan dari pendaftar paling awal: nama, waktu daftar, status kelayakan (chip), NIK tersamar (contoh 3302xxxxxxxx0012). Aksi per baris: Lihat Detail, Setujui, Tolak.
- Tombol Tolak membuka modal dengan isian alasan wajib.
- Saat kuota 30 tercapai: tombol Setujui nonaktif dan muncul banner "Kuota penuh, sisa antrean ditolak otomatis".
- Panel kanan: log aktivitas keputusan terbaru.

LAYAR 2 — Presensi sesi offline-first (pengguna: Instruktur, utamakan mobile 390px)
- Header: nama kelas, "Sesi 8 dari 10", indikator koneksi (Online/Offline), lencana "3 data belum tersinkron".
- Daftar peserta sebagai kartu besar berisi nama (tanpa NIK) dan tiga tombol sentuh besar: Hadir, Izin, Alfa (tinggi minimal 48px, warna sesuai status).
- Tombol "Sinkronkan" di bawah (sticky) dan pesan status: tersimpan lokal, sedang dikirim, berhasil, perlu dicoba ulang.

LAYAR 3 — Evaluasi, pengesahan, dan surat hasil (pengguna: Instruktur dan Pengurus inti, desktop)
- Kartu ringkasan peserta: jumlah HADIR dari 10 sesi (bilah progres), nilai praktik, status hasil (chip), ringkasan dasar keputusan (syarat: minimal 8 HADIR dan nilai ≥ 75,00).
- Mode Instruktur: hanya kolom input nilai praktik.
- Mode Pengurus inti: tombol "Sahkan" yang aktif hanya bila 10 sesi dan nilai sudah lengkap.
- Setelah LULUS disahkan: kartu pratinjau "Surat Keterangan Hasil Pelatihan DayaMuda" dengan nomor registrasi, total JP, tombol Unduh PDF, dan label "Dokumen internal, bukan sertifikat kompetensi BNSP/LSP".

LAYAR LOGIN
- Dua tab: "Staf" (username + kata sandi) dan "Peserta" (kode peserta + PIN 6 digit), gaya kartu tengah yang bersih.

CATATAN
- Jangan menampilkan NIK utuh di layar mana pun kecuali halaman detail Selektor.
- Gunakan data contoh bernuansa desa di Jawa Tengah (nama dan dusun fiktif).
- Output: desain konsisten antar layar dengan komponen yang sama (kartu, chip status, tombol, tabel).