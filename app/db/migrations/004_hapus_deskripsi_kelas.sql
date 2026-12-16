-- Kolom deskripsi kelas (migrasi 003, di luar G1) dihapus agar skema kembali sesuai ERD G1 E-03.
-- Topik per sesi tetap disimpan di sesi_pelatihan.keterangan (E-04). Berkas 003 sudah dihapus,
-- jadi basis data baru tidak pernah punya kolom ini; basis data lama kehilangan kolomnya di sini.
ALTER TABLE kelas_pelatihan DROP COLUMN IF EXISTS deskripsi;
