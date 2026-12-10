-- REQ-D05: AUDIT_LOG hanya boleh ditambah. Dua lapis pengaman:
-- 1) hak akses: akun aplikasi hanya punya SELECT dan INSERT pada audit_log (diberikan oleh db/migrasi.js);
-- 2) trigger berikut menolak UPDATE dan DELETE oleh akun mana pun, termasuk akun migrasi.
-- TRUNCATE tidak memicu trigger, tetapi butuh hak DROP yang tidak dimiliki akun aplikasi.

CREATE TRIGGER audit_log_tolak_ubah BEFORE UPDATE ON audit_log FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'AUDIT_LOG hanya boleh ditambah, tidak boleh diubah';

CREATE TRIGGER audit_log_tolak_hapus BEFORE DELETE ON audit_log FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'AUDIT_LOG hanya boleh ditambah, tidak boleh dihapus';
