// P-1.2 Verifikasi dan Kunci Kuota (REQ-F02, REQ-D01, REQ-D05, REQ-N01).
// Antrean urut created_at naik dengan NIK samaran. NIK utuh hanya dibuka untuk halaman detail Selektor.
// Keputusan Setujui/Tolak final; persetujuan dikunci per kelas (SELECT ... FOR UPDATE) agar kuota tidak tembus.
const { AppError } = require('../lib/galat');
const aturan = require('../lib/aturan');
const { dekripsiNik } = require('../lib/keamanan');
const { tanggalDiZona, formatWaktu } = require('../lib/waktu');
const { transaksi, keSql, keDate } = require('../db/pool');

const KEPUTUSAN = { SETUJUI: 'DISETUJUI', TOLAK: 'DITOLAK' };

// Saran alasan di dialog Tolak (Selektor tetap boleh menulis sendiri).
const ALASAN_SARAN = [
  'Domisili di luar wilayah desa yang dilayani',
  'Data tidak sesuai saat verifikasi langsung',
  'Pendaftar membatalkan sendiri',
];

/**
 * Alasan tolak otomatis setelah kuota penuh (REQ-D01 kriteria 2).
 * G1 menulis "(30 peserta)". Keputusan sementara (Fitur_MVP 7): angka mengikuti kuota kelas,
 * sehingga untuk kuota 30 teksnya sama persis dengan G1.
 */
const alasanKuotaPenuh = (kuota) => `Kuota kelas telah terpenuhi (${kuota} peserta)`;

const galat = {
  tidakAda: () => new AppError(404, 'ERR_NOT_FOUND', 'Pendaftaran tidak ditemukan.'),
  kuotaPenuh: () => new AppError(409, 'ERR_QUOTA_FULL',
    'Kuota kelas telah terpenuhi. Pendaftar ini tidak bisa disetujui; sisa antrean sudah ditolak otomatis oleh sistem.'),
  sudahDiputuskan: () => new AppError(409, 'ERR_ALREADY_DECIDED',
    'Pendaftaran ini sudah diputuskan. Keputusan tidak bisa diubah.'),
  kelasTutup: () => new AppError(409, 'ERR_CLASS_NOT_OPEN',
    'Kelas ini tidak sedang membuka pendaftaran, jadi pendaftar tidak bisa disetujui.'),
  alasanWajib: () => new AppError(422, 'ERR_REASON_MANDATORY', 'Alasan penolakan wajib diisi.', { field: 'alasan_penolakan' }),
};

/** Kode wilayah NIK berbeda dari desa (REQ-D04 f). Dihitung di server; hanya hasil ya/tidak yang keluar. */
function wilayahBerbeda(nikEnkripsi, cfg) {
  if (!cfg.desa.kodeKecamatan || !cfg.kunci.nikEnkripsi) return false;
  try {
    return dekripsiNik(nikEnkripsi, cfg.kunci.nikEnkripsi).slice(0, 6) !== cfg.desa.kodeKecamatan;
  } catch {
    return false;
  }
}

async function ambilKelas(db, kelasId) {
  const rows = await db.query(
    `SELECT k.kelas_id, k.nama_kelas, k.status_kelas, k.kuota_maks,
            (SELECT COUNT(*) FROM pendaftaran p WHERE p.kelas_id = k.kelas_id AND p.status_pendaftaran = 'DISETUJUI') AS disetujui
       FROM kelas_pelatihan k WHERE k.kelas_id = ?`, [kelasId]);
  if (!rows.length) return null;
  const k = rows[0];
  return { id: k.kelas_id, nama: k.nama_kelas, status: k.status_kelas, kuota: k.kuota_maks, disetujui: Number(k.disetujui) };
}

/**
 * Antrean DIAJUKAN satu kelas, urut created_at naik (REQ-F02 kriteria 1). Tanpa NIK utuh (REQ-N01).
 * @returns {Promise<{ kelas: object, antrean: object[] } | null>}
 */
async function antrean(pool, kelasId, { cfg, sekarang }) {
  const kelas = await ambilKelas(pool, kelasId);
  if (!kelas) return null;
  const hariIni = tanggalDiZona(sekarang, cfg.zonaWaktu);
  const rows = await pool.query(
    `SELECT d.pendaftaran_id, d.created_at, s.nama, s.nik_samaran, s.nik_enkripsi, s.jenis_kelamin, s.tanggal_lahir, s.dusun_rw
       FROM pendaftaran d JOIN peserta s ON s.peserta_id = d.peserta_id
      WHERE d.kelas_id = ? AND d.status_pendaftaran = 'DIAJUKAN'
      ORDER BY d.created_at ASC, d.pendaftaran_id ASC`, [kelasId]);
  return {
    kelas,
    antrean: rows.map((r) => {
      const dibuat = keDate(r.created_at);
      return {
        pendaftaran_id: r.pendaftaran_id,
        nama: r.nama,
        nik_samaran: r.nik_samaran,
        jenis_kelamin: r.jenis_kelamin,
        usia: aturan.hitungUsia(r.tanggal_lahir, hariIni),
        dusun_rw: r.dusun_rw,
        created_at: dibuat.toISOString(),
        daftar: formatWaktu(dibuat, cfg.zonaWaktu),
        wilayah_berbeda: wilayahBerbeda(r.nik_enkripsi, cfg),
      };
    }),
  };
}

/**
 * Data halaman detail. NIK utuh hanya untuk Selektor (REQ-N01, matriks G1 5.3), dan setiap
 * pembukaan NIK utuh dicatat di audit (aksi LIHAT_NIK, tanpa NIK).
 */
async function detail(pool, pendaftaranId, { cfg, sekarang, pelaku }) {
  const rows = await pool.query(
    `SELECT d.pendaftaran_id, d.kelas_id, d.created_at, d.status_pendaftaran, d.diputuskan_pada, d.alasan_penolakan,
            d.didaftarkan_oleh, u.nama AS pemutus, s.peserta_id, s.nama, s.kode_peserta, s.nik_samaran, s.nik_enkripsi, s.jenis_kelamin,
            s.tanggal_lahir, s.dusun_rw, s.no_wa
       FROM pendaftaran d
       JOIN peserta s ON s.peserta_id = d.peserta_id
       LEFT JOIN pengguna u ON u.pengguna_id = d.diputuskan_oleh
      WHERE d.pendaftaran_id = ?`, [pendaftaranId]);
  if (!rows.length) return null;
  const r = rows[0];
  const bolehNik = pelaku.peran === 'SELEKTOR';
  const hasil = {
    pendaftaran_id: r.pendaftaran_id,
    kelas: await ambilKelas(pool, r.kelas_id),
    status_pendaftaran: r.status_pendaftaran,
    peserta_id: r.peserta_id,
    nama: r.nama,
    kode_peserta: r.kode_peserta,
    nik_samaran: r.nik_samaran,
    nik: bolehNik ? dekripsiNik(r.nik_enkripsi, cfg.kunci.nikEnkripsi) : null,
    jenis_kelamin: r.jenis_kelamin,
    tanggal_lahir: r.tanggal_lahir,
    usia: aturan.hitungUsia(r.tanggal_lahir, tanggalDiZona(sekarang, cfg.zonaWaktu)),
    dusun_rw: r.dusun_rw,
    no_wa: r.no_wa,
    dibantu: r.didaftarkan_oleh !== null,
    daftar: formatWaktu(keDate(r.created_at), cfg.zonaWaktu),
    diputuskan: r.diputuskan_pada ? formatWaktu(keDate(r.diputuskan_pada), cfg.zonaWaktu) : null,
    pemutus: r.diputuskan_pada ? (r.pemutus || 'Sistem') : null,
    alasan_penolakan: r.alasan_penolakan,
    wilayah_berbeda: wilayahBerbeda(r.nik_enkripsi, cfg),
  };
  if (bolehNik) {
    await pool.query(
      `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, waktu_aksi)
       VALUES ('STAF', ?, 'PENDAFTARAN', ?, 'LIHAT_NIK', ?)`,
      [pelaku.id, r.pendaftaran_id, keSql(sekarang)],
    );
  }
  return hasil;
}

/** Periksa isian keputusan. */
function bersihkanKeputusan(body) {
  const b = body && typeof body === 'object' ? body : {};
  const keputusan = b.keputusan;
  if (!Object.hasOwn(KEPUTUSAN, keputusan)) {
    throw new AppError(400, 'ERR_VALIDATION', 'Keputusan harus SETUJUI atau TOLAK.', { field: 'keputusan' });
  }
  if (keputusan === 'SETUJUI') return { keputusan, alasan: null };
  const alasan = typeof b.alasan_penolakan === 'string' ? b.alasan_penolakan.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  if (!alasan) throw galat.alasanWajib();
  if (alasan.length > 255) {
    throw new AppError(400, 'ERR_VALIDATION', 'Alasan paling banyak 255 karakter.', { field: 'alasan_penolakan' });
  }
  // Alasan tampil ke pendaftar dan masuk audit: jangan sampai memuat NIK (REQ-D05 kriteria 3).
  if (/\d{16}/.test(alasan.replace(/[\s.-]/g, ''))) {
    throw new AppError(400, 'ERR_VALIDATION', 'Alasan tidak boleh memuat NIK.', { field: 'alasan_penolakan' });
  }
  return { keputusan, alasan };
}

const audit = (conn, { aktor, penggunaId = null, entitas, id, aksi, sebelum, sesudah, alasan = null, waktu }) => conn.query(
  `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [aktor, penggunaId, entitas, id, aksi, sebelum, sesudah, alasan, waktu],
);

/**
 * Simpan keputusan Selektor (G1 5.5 API 2, PSPEC P-1.2).
 * Urutan kunci selalu: baris kelas dulu, baru baris pendaftaran. Semua keputusan pada satu kelas
 * jadi berurutan, dan tidak ada siklus kunci dengan tolak otomatis.
 * @param {{ pelaku: { id: number }, sekarang: Date }} konteks
 */
async function putuskan(pool, pendaftaranId, body, { pelaku, sekarang }) {
  const { keputusan, alasan } = bersihkanKeputusan(body);
  if (!Number.isSafeInteger(pendaftaranId) || pendaftaranId <= 0) throw galat.tidakAda();

  // kelas_id sebuah pendaftaran tidak pernah berubah, jadi aman dibaca di luar transaksi.
  // (Dibaca di dalam transaksi akan membuka snapshot lama sebelum kunci kelas didapat.)
  const cari = await pool.query('SELECT kelas_id FROM pendaftaran WHERE pendaftaran_id = ?', [pendaftaranId]);
  if (!cari.length) throw galat.tidakAda();
  const kelasId = cari[0].kelas_id;
  const waktu = keSql(sekarang);
  const diputuskanPada = new Date(Math.floor(sekarang.getTime() / 1000) * 1000).toISOString(); // DATETIME tanpa milidetik

  const jalankan = () => transaksi(pool, async (conn) => {
    const [kelas] = await conn.query(
      'SELECT kelas_id, status_kelas, kuota_maks FROM kelas_pelatihan WHERE kelas_id = ? FOR UPDATE', [kelasId]);
    const [p] = await conn.query(
      'SELECT status_pendaftaran, diputuskan_oleh FROM pendaftaran WHERE pendaftaran_id = ? FOR UPDATE', [pendaftaranId]);
    // Bacaan berkunci selalu melihat data terbaru, bukan snapshot transaksi.
    const hitung = async () => Number((await conn.query(
      "SELECT COUNT(*) AS n FROM pendaftaran WHERE kelas_id = ? AND status_pendaftaran = 'DISETUJUI' LOCK IN SHARE MODE",
      [kelasId]))[0].n);

    if (p.status_pendaftaran !== 'DIAJUKAN') {
      // Kalah balapan di posisi terakhir: pendaftar ini sudah ditolak otomatis karena kuota penuh.
      const tolakOtomatis = p.status_pendaftaran === 'DITOLAK' && p.diputuskan_oleh === null;
      if (keputusan === 'SETUJUI' && tolakOtomatis) throw galat.kuotaPenuh();
      throw galat.sudahDiputuskan();
    }

    if (keputusan === 'TOLAK') {
      await conn.query(
        `UPDATE pendaftaran SET status_pendaftaran = 'DITOLAK', alasan_penolakan = ?, diputuskan_oleh = ?, diputuskan_pada = ?
          WHERE pendaftaran_id = ?`, [alasan, pelaku.id, waktu, pendaftaranId]);
      await audit(conn, { aktor: 'STAF', penggunaId: pelaku.id, entitas: 'PENDAFTARAN', id: pendaftaranId, aksi: 'TOLAK',
        sebelum: 'DIAJUKAN', sesudah: 'DITOLAK', alasan, waktu });
      return { status_pendaftaran: 'DITOLAK', kuota_disetujui: await hitung(), kuota_penuh: kelas.status_kelas === 'KUOTA_PENUH', ditolak_otomatis: 0 };
    }

    // SETUJUI (REQ-D01): hitung di bawah kunci kelas, setujui hanya bila kuota belum penuh.
    if (kelas.status_kelas === 'KUOTA_PENUH') throw galat.kuotaPenuh();
    if (kelas.status_kelas !== 'DIBUKA') throw galat.kelasTutup();
    const terisi = await hitung();
    if (terisi >= kelas.kuota_maks) throw galat.kuotaPenuh();

    await conn.query(
      `UPDATE pendaftaran SET status_pendaftaran = 'DISETUJUI', diputuskan_oleh = ?, diputuskan_pada = ?
        WHERE pendaftaran_id = ?`, [pelaku.id, waktu, pendaftaranId]);
    await audit(conn, { aktor: 'STAF', penggunaId: pelaku.id, entitas: 'PENDAFTARAN', id: pendaftaranId, aksi: 'SETUJUI',
      sebelum: 'DIAJUKAN', sesudah: 'DISETUJUI', waktu });

    let ditolakOtomatis = 0;
    const penuh = terisi + 1 >= kelas.kuota_maks;
    if (penuh) {
      // Peserta terakhir: kelas KUOTA_PENUH, sisa antrean DITOLAK oleh SISTEM dalam transaksi yang sama.
      await conn.query("UPDATE kelas_pelatihan SET status_kelas = 'KUOTA_PENUH' WHERE kelas_id = ?", [kelasId]);
      await audit(conn, { aktor: 'SISTEM', entitas: 'KELAS', id: kelasId, aksi: 'KUOTA_PENUH',
        sebelum: 'DIBUKA', sesudah: 'KUOTA_PENUH', waktu });
      const alasanOtomatis = alasanKuotaPenuh(kelas.kuota_maks);
      const sisa = await conn.query(
        "SELECT pendaftaran_id FROM pendaftaran WHERE kelas_id = ? AND status_pendaftaran = 'DIAJUKAN' FOR UPDATE", [kelasId]);
      if (sisa.length) {
        await conn.query(
          `UPDATE pendaftaran SET status_pendaftaran = 'DITOLAK', alasan_penolakan = ?, diputuskan_oleh = NULL, diputuskan_pada = ?
            WHERE kelas_id = ? AND status_pendaftaran = 'DIAJUKAN'`, [alasanOtomatis, waktu, kelasId]);
        await conn.batch(
          `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
           VALUES ('SISTEM', NULL, 'PENDAFTARAN', ?, 'TOLAK_OTOMATIS', 'DIAJUKAN', 'DITOLAK', ?, ?)`,
          sisa.map((s) => [s.pendaftaran_id, alasanOtomatis, waktu]));
        ditolakOtomatis = sisa.length;
      }
    }
    return { status_pendaftaran: 'DISETUJUI', kuota_disetujui: terisi + 1, kuota_penuh: penuh, ditolak_otomatis: ditolakOtomatis };
  });

  let hasil;
  try {
    hasil = await jalankan();
  } catch (err) {
    // Kebuntuan kunci jarang terjadi karena urutan kunci tetap; bila tetap terjadi, ulang sekali.
    if (err.errno === 1213 || err.code === 'ER_LOCK_DEADLOCK') hasil = await jalankan();
    else throw err;
  }
  return { pendaftaran_id: pendaftaranId, ...hasil, diputuskan_pada: diputuskanPada };
}

module.exports = { antrean, detail, putuskan, bersihkanKeputusan, alasanKuotaPenuh, ALASAN_SARAN };
