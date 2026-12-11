-- Keputusan sementara di luar G1 (12 Des 2026): dashboard pilih kelas untuk calon peserta.
-- Satu kolom opsional untuk deskripsi singkat kelas. Topik tiap sesi memakai kolom
-- sesi_pelatihan.keterangan yang sudah ada di G1, jadi tidak ada kolom silabus baru.
ALTER TABLE kelas_pelatihan
  ADD COLUMN deskripsi VARCHAR(500) NULL COMMENT 'Deskripsi singkat untuk calon peserta (di luar G1)' AFTER jenis_keterampilan;
