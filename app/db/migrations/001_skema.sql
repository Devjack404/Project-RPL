-- DayaMuda · skema awal dari G1 ERD (4.4) dan kamus data (Lampiran L2), E-01..E-09.
-- Semua kunci utama BIGINT AUTO_INCREMENT. Semua waktu disimpan UTC (waktu server);
-- koneksi aplikasi memakai time_zone '+00:00'. Pengecualian: presensi.dicatat_pada = waktu di HP.

-- E-01 PENGGUNA (akun staf)
CREATE TABLE pengguna (
  pengguna_id   BIGINT       NOT NULL AUTO_INCREMENT,
  nama          VARCHAR(100) NOT NULL,
  username      VARCHAR(60)  NOT NULL,
  password_hash VARCHAR(255) NOT NULL COMMENT 'Hash Argon2id (format PHC)',
  peran         ENUM('SELEKTOR','INSTRUKTUR','PENGURUS') NOT NULL,
  aktif         BOOLEAN      NOT NULL DEFAULT TRUE,
  dibuat_pada   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (pengguna_id),
  UNIQUE KEY uq_pengguna_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- E-02 PESERTA. NIK tidak pernah disimpan mentah: enkripsi + HMAC + samaran.
CREATE TABLE peserta (
  peserta_id            BIGINT        NOT NULL AUTO_INCREMENT,
  kode_peserta          CHAR(9)       NOT NULL COMMENT 'Kode login acak, contoh DM-7K3Q9P',
  pin_hash              VARCHAR(255)  NOT NULL COMMENT 'Hash Argon2id dari PIN 6 digit',
  nama                  VARCHAR(100)  NOT NULL,
  nik_enkripsi          VARBINARY(64) NOT NULL COMMENT 'AES-256-GCM; hanya dibuka server untuk detail Selektor',
  nik_hash              CHAR(64)      NOT NULL COMMENT 'HMAC-SHA256 berkunci, pencegah NIK kembar',
  nik_samaran           CHAR(16)      NOT NULL COMMENT 'Contoh 3302xxxxxxxx0012',
  jenis_kelamin         ENUM('L','P') NOT NULL,
  tanggal_lahir         DATE          NOT NULL,
  dusun_rw              VARCHAR(50)   NOT NULL,
  no_wa                 VARCHAR(20)   NOT NULL,
  persetujuan_data_pada DATETIME      NOT NULL,
  dibuat_pada           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (peserta_id),
  UNIQUE KEY uq_peserta_kode (kode_peserta),
  UNIQUE KEY uq_peserta_nik_hash (nik_hash),
  CONSTRAINT ck_peserta_kode CHECK (kode_peserta REGEXP '^DM-[A-Z0-9]{6}$'),
  CONSTRAINT ck_peserta_nik_hash CHECK (nik_hash REGEXP '^[0-9a-f]{64}$'),
  CONSTRAINT ck_peserta_nik_samaran CHECK (nik_samaran REGEXP '^[0-9]{4}x{8}[0-9]{4}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- E-03 KELAS_PELATIHAN
CREATE TABLE kelas_pelatihan (
  kelas_id           BIGINT       NOT NULL AUTO_INCREMENT,
  nama_kelas         VARCHAR(120) NOT NULL,
  jenis_keterampilan VARCHAR(100) NOT NULL,
  tanggal_mulai      DATE         NOT NULL,
  tanggal_selesai    DATE         NOT NULL,
  kuota_maks         TINYINT      NOT NULL DEFAULT 30,
  instruktur_id      BIGINT       NOT NULL COMMENT 'Harus akun berperan INSTRUKTUR (dicek aplikasi)',
  status_kelas       ENUM('DRAF','DIBUKA','KUOTA_PENUH','BERJALAN','SELESAI') NOT NULL DEFAULT 'DRAF',
  dibuat_pada        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (kelas_id),
  KEY ix_kelas_status (status_kelas),
  CONSTRAINT fk_kelas_instruktur FOREIGN KEY (instruktur_id) REFERENCES pengguna (pengguna_id),
  CONSTRAINT ck_kelas_kuota CHECK (kuota_maks BETWEEN 1 AND 30),
  CONSTRAINT ck_kelas_tanggal CHECK (tanggal_selesai >= tanggal_mulai)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- E-04 SESI_PELATIHAN
CREATE TABLE sesi_pelatihan (
  sesi_id       BIGINT       NOT NULL AUTO_INCREMENT,
  kelas_id      BIGINT       NOT NULL,
  nomor_sesi    TINYINT      NOT NULL,
  waktu_mulai   DATETIME     NOT NULL,
  waktu_selesai DATETIME     NOT NULL,
  durasi_jp     TINYINT      NOT NULL,
  keterangan    VARCHAR(255) NULL,
  PRIMARY KEY (sesi_id),
  UNIQUE KEY uq_sesi_kelas_nomor (kelas_id, nomor_sesi),
  CONSTRAINT fk_sesi_kelas FOREIGN KEY (kelas_id) REFERENCES kelas_pelatihan (kelas_id),
  CONSTRAINT ck_sesi_nomor CHECK (nomor_sesi BETWEEN 1 AND 10),
  CONSTRAINT ck_sesi_waktu CHECK (waktu_selesai > waktu_mulai),
  CONSTRAINT ck_sesi_jp CHECK (durasi_jp BETWEEN 1 AND 10)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- E-05 PENDAFTARAN
CREATE TABLE pendaftaran (
  pendaftaran_id     BIGINT      NOT NULL AUTO_INCREMENT,
  peserta_id         BIGINT      NOT NULL,
  kelas_id           BIGINT      NOT NULL,
  created_at         DATETIME(3) NOT NULL COMMENT 'Waktu server; dasar urutan antrean',
  status_pendaftaran ENUM('DIAJUKAN','DISETUJUI','DITOLAK','MENGUNDURKAN_DIRI') NOT NULL DEFAULT 'DIAJUKAN',
  didaftarkan_oleh   BIGINT      NULL COMMENT 'Terisi bila dibantu Selektor (REQ-F05)',
  diputuskan_oleh    BIGINT      NULL COMMENT 'NULL bila ditolak otomatis oleh sistem',
  diputuskan_pada    DATETIME    NULL,
  alasan_penolakan   VARCHAR(255) NULL,
  PRIMARY KEY (pendaftaran_id),
  UNIQUE KEY uq_pendaftaran_peserta_kelas (peserta_id, kelas_id),
  KEY ix_pendaftaran_antrean (kelas_id, status_pendaftaran, created_at),
  CONSTRAINT fk_pendaftaran_peserta FOREIGN KEY (peserta_id) REFERENCES peserta (peserta_id),
  CONSTRAINT fk_pendaftaran_kelas FOREIGN KEY (kelas_id) REFERENCES kelas_pelatihan (kelas_id),
  CONSTRAINT fk_pendaftaran_didaftarkan FOREIGN KEY (didaftarkan_oleh) REFERENCES pengguna (pengguna_id),
  CONSTRAINT fk_pendaftaran_diputuskan FOREIGN KEY (diputuskan_oleh) REFERENCES pengguna (pengguna_id),
  CONSTRAINT ck_pendaftaran_alasan CHECK (
    status_pendaftaran <> 'DITOLAK' OR (alasan_penolakan IS NOT NULL AND TRIM(alasan_penolakan) <> '')
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- E-06 PRESENSI
CREATE TABLE presensi (
  presensi_id    BIGINT       NOT NULL AUTO_INCREMENT,
  pendaftaran_id BIGINT       NOT NULL,
  sesi_id        BIGINT       NOT NULL COMMENT 'Harus satu kelas dengan pendaftaran (dicek aplikasi)',
  status_hadir   ENUM('HADIR','IZIN','ALFA') NOT NULL,
  dicatat_oleh   BIGINT       NOT NULL,
  dicatat_pada   DATETIME     NOT NULL COMMENT 'Waktu dicatat di HP',
  sync_key       VARCHAR(100) NOT NULL,
  PRIMARY KEY (presensi_id),
  UNIQUE KEY uq_presensi_pendaftaran_sesi (pendaftaran_id, sesi_id),
  UNIQUE KEY uq_presensi_sync_key (sync_key),
  CONSTRAINT fk_presensi_pendaftaran FOREIGN KEY (pendaftaran_id) REFERENCES pendaftaran (pendaftaran_id),
  CONSTRAINT fk_presensi_sesi FOREIGN KEY (sesi_id) REFERENCES sesi_pelatihan (sesi_id),
  CONSTRAINT fk_presensi_pencatat FOREIGN KEY (dicatat_oleh) REFERENCES pengguna (pengguna_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- E-07 EVALUASI_PRAKTIK
CREATE TABLE evaluasi_praktik (
  evaluasi_id      BIGINT       NOT NULL AUTO_INCREMENT,
  pendaftaran_id   BIGINT       NOT NULL,
  instruktur_id    BIGINT       NOT NULL,
  nilai_praktik    DECIMAL(5,2) NULL COMMENT 'NULL bila belum diisi; tidak dibulatkan',
  dinilai_pada     DATETIME     NULL,
  status_kelulusan ENUM('BELUM_DAPAT_DIEVALUASI','LULUS','TIDAK_LULUS') NOT NULL DEFAULT 'BELUM_DAPAT_DIEVALUASI',
  disahkan_oleh    BIGINT       NULL COMMENT 'Pengurus inti; NULL = belum sah',
  disahkan_pada    DATETIME     NULL,
  catatan          VARCHAR(500) NULL,
  PRIMARY KEY (evaluasi_id),
  UNIQUE KEY uq_evaluasi_pendaftaran (pendaftaran_id),
  CONSTRAINT fk_evaluasi_pendaftaran FOREIGN KEY (pendaftaran_id) REFERENCES pendaftaran (pendaftaran_id),
  CONSTRAINT fk_evaluasi_instruktur FOREIGN KEY (instruktur_id) REFERENCES pengguna (pengguna_id),
  CONSTRAINT fk_evaluasi_pengesah FOREIGN KEY (disahkan_oleh) REFERENCES pengguna (pengguna_id),
  CONSTRAINT ck_evaluasi_nilai CHECK (nilai_praktik IS NULL OR nilai_praktik BETWEEN 0 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- E-08 SURAT_HASIL
CREATE TABLE surat_hasil (
  surat_id         BIGINT       NOT NULL AUTO_INCREMENT,
  pendaftaran_id   BIGINT       NOT NULL,
  nomor_registrasi VARCHAR(40)  NOT NULL COMMENT 'Contoh SKHP/DM/2026/0001',
  tanggal_terbit   DATE         NOT NULL,
  total_jp         SMALLINT     NOT NULL,
  lokasi_file_pdf  VARCHAR(255) NOT NULL,
  status_surat     ENUM('TERBIT','DIBATALKAN') NOT NULL DEFAULT 'TERBIT',
  PRIMARY KEY (surat_id),
  UNIQUE KEY uq_surat_pendaftaran (pendaftaran_id),
  UNIQUE KEY uq_surat_nomor (nomor_registrasi),
  CONSTRAINT fk_surat_pendaftaran FOREIGN KEY (pendaftaran_id) REFERENCES pendaftaran (pendaftaran_id),
  CONSTRAINT ck_surat_jp CHECK (total_jp > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- E-09 AUDIT_LOG. Hanya ditambah (lihat 002_audit_append_only.sql dan hak akses di db/migrasi.js).
-- CHECK menolak 16 angka berurutan di kolom teks, sebagai pengaman terakhir agar NIK utuh tidak masuk.
CREATE TABLE audit_log (
  audit_id      BIGINT       NOT NULL AUTO_INCREMENT,
  aktor         ENUM('STAF','PESERTA','SISTEM') NOT NULL,
  pengguna_id   BIGINT       NULL,
  entitas       VARCHAR(30)  NOT NULL,
  entitas_id    BIGINT       NOT NULL,
  aksi          VARCHAR(50)  NOT NULL,
  nilai_sebelum VARCHAR(100) NULL,
  nilai_sesudah VARCHAR(100) NULL,
  alasan        VARCHAR(255) NULL,
  waktu_aksi    DATETIME     NOT NULL,
  PRIMARY KEY (audit_id),
  KEY ix_audit_entitas (entitas, entitas_id),
  KEY ix_audit_waktu (waktu_aksi),
  CONSTRAINT fk_audit_pengguna FOREIGN KEY (pengguna_id) REFERENCES pengguna (pengguna_id),
  CONSTRAINT ck_audit_staf CHECK (aktor <> 'STAF' OR pengguna_id IS NOT NULL),
  CONSTRAINT ck_audit_tanpa_nik CHECK (
        COALESCE(nilai_sebelum, '') NOT REGEXP '[0-9]{16}'
    AND COALESCE(nilai_sesudah, '') NOT REGEXP '[0-9]{16}'
    AND COALESCE(alasan, '')        NOT REGEXP '[0-9]{16}'
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tambahan di luar ERD (Kebutuhan_Teknis 8): penyimpanan sesi login cookie.
CREATE TABLE sesi_login (
  sid          VARCHAR(128) NOT NULL,
  data         TEXT         NOT NULL,
  kedaluwarsa  DATETIME     NOT NULL,
  PRIMARY KEY (sid),
  KEY ix_sesi_kedaluwarsa (kedaluwarsa)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
