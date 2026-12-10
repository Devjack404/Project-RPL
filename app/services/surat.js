// P-4 Terbitkan Surat (REQ-D06, E-08 SURAT_HASIL, REQ-D05).
// Surat terbit untuk peserta LULUS yang sudah disahkan, di transaksi pengesahan yang sama (tanggal terbit =
// tanggal pengesahan, metrik M4). Nomor registrasi urut per tahun: SKHP/DM/2026/0001. Total JP = jumlah
// durasi_jp 10 sesi kelas. Setiap penerbitan dicatat di audit_log (aktor SISTEM, tanpa NIK).
// Berkas PDF ditulis ke cfg.suratDir sesudah transaksi; bila hilang, dibuat ulang dari basis data saat diunduh.
const fs = require('node:fs/promises');
const path = require('node:path');
const { AppError } = require('../lib/galat');
const { JUMLAH_SESI } = require('../lib/kelulusan');
const { tanggalDiZona } = require('../lib/waktu');
const { buatPdfSurat, namaBerkas } = require('../lib/surat-pdf');
const { transaksi, keSql, keDate } = require('../db/pool');

const AWALAN = 'SKHP/DM';

const galat = {
  bukanMilik: () => new AppError(403, 'ERR_FORBIDDEN_OWNER', 'Data ini bukan milik Anda.'),
  belumAda: () => new AppError(409, 'ERR_LETTER_NOT_AVAILABLE',
    'Surat hanya untuk peserta yang dinyatakan Lulus dan hasilnya sudah disahkan Pengurus inti.'),
  dibatalkan: () => new AppError(409, 'ERR_LETTER_REVOKED', 'Surat ini sudah dibatalkan. Hubungi Pengurus inti.'),
  sesiTidakLengkap: () => new AppError(409, 'ERR_SESSIONS_INCOMPLETE',
    `Kelas ini belum punya ${JUMLAH_SESI} sesi, jadi total JP surat belum bisa dihitung.`),
};

/** Nomor urut terakhir tahun ini. Baris surat tahun itu dikunci agar dua penerbitan tidak memakai nomor sama. */
async function urutTerakhir(conn, tahun) {
  const [r] = await conn.query(
    `SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(nomor_registrasi, '/', -1) AS UNSIGNED)), 0) AS urut
       FROM surat_hasil WHERE nomor_registrasi LIKE ? FOR UPDATE`, [`${AWALAN}/${tahun}/%`]);
  return Number(r.urut);
}

/**
 * Terbitkan surat untuk semua peserta LULUS yang sudah sah di satu kelas dan belum punya surat.
 * Wajib dipanggil di dalam transaksi yang sudah mengunci baris kelas (SELECT ... FOR UPDATE).
 * @returns {Promise<number[]>} surat_id yang baru terbit
 */
async function terbitkanKelas(conn, kelasId, { sekarang, cfg }) {
  const calon = await conn.query(
    `SELECT d.pendaftaran_id FROM pendaftaran d
       JOIN peserta s ON s.peserta_id = d.peserta_id
       JOIN evaluasi_praktik e ON e.pendaftaran_id = d.pendaftaran_id
       LEFT JOIN surat_hasil h ON h.pendaftaran_id = d.pendaftaran_id
      WHERE d.kelas_id = ? AND d.status_pendaftaran = 'DISETUJUI'
        AND e.status_kelulusan = 'LULUS' AND e.disahkan_oleh IS NOT NULL AND h.surat_id IS NULL
      ORDER BY s.nama, d.pendaftaran_id`, [kelasId]);
  if (!calon.length) return [];

  const [jp] = await conn.query(
    'SELECT COUNT(*) AS n, COALESCE(SUM(durasi_jp), 0) AS total FROM sesi_pelatihan WHERE kelas_id = ?', [kelasId]);
  if (Number(jp.n) !== JUMLAH_SESI) throw galat.sesiTidakLengkap();
  const totalJp = Number(jp.total);

  const tanggal = tanggalDiZona(sekarang, cfg.zonaWaktu);
  const tahun = tanggal.slice(0, 4);
  let urut = await urutTerakhir(conn, tahun);
  const waktu = keSql(sekarang);
  const ids = [];
  for (const c of calon) {
    urut += 1;
    const nomor = `${AWALAN}/${tahun}/${String(urut).padStart(4, '0')}`;
    const r = await conn.query(
      `INSERT INTO surat_hasil (pendaftaran_id, nomor_registrasi, tanggal_terbit, total_jp, lokasi_file_pdf, status_surat)
       VALUES (?, ?, ?, ?, ?, 'TERBIT')`, [c.pendaftaran_id, nomor, tanggal, totalJp, namaBerkas(nomor)]);
    await conn.query(
      `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
       VALUES ('SISTEM', NULL, 'SURAT', ?, 'TERBITKAN_SURAT', NULL, ?, ?, ?)`,
      [r.insertId, nomor, `Pendaftaran ${c.pendaftaran_id}; total ${totalJp} JP dari ${JUMLAH_SESI} sesi`, waktu]);
    ids.push(r.insertId);
  }
  return ids;
}

/** Semua data isi PDF satu surat (tanpa NIK). */
async function dataSurat(db, suratId, cfg) {
  const [r] = await db.query(
    `SELECT h.surat_id, h.pendaftaran_id, h.nomor_registrasi, h.tanggal_terbit, h.total_jp, h.lokasi_file_pdf, h.status_surat,
            s.nama, s.dusun_rw, k.kelas_id, k.nama_kelas, k.jenis_keterampilan, k.tanggal_mulai, k.tanggal_selesai,
            e.nilai_praktik, e.disahkan_pada, g.nama AS pengesah,
            (SELECT COUNT(*) FROM presensi p JOIN sesi_pelatihan x ON x.sesi_id = p.sesi_id
              WHERE p.pendaftaran_id = d.pendaftaran_id AND x.kelas_id = d.kelas_id AND p.status_hadir = 'HADIR') AS hadir
       FROM surat_hasil h
       JOIN pendaftaran d ON d.pendaftaran_id = h.pendaftaran_id
       JOIN peserta s ON s.peserta_id = d.peserta_id
       JOIN kelas_pelatihan k ON k.kelas_id = d.kelas_id
       JOIN evaluasi_praktik e ON e.pendaftaran_id = d.pendaftaran_id
       JOIN pengguna g ON g.pengguna_id = e.disahkan_oleh
      WHERE h.surat_id = ?`, [suratId]);
  if (!r) return null;
  const sesi = await db.query('SELECT durasi_jp FROM sesi_pelatihan WHERE kelas_id = ? ORDER BY nomor_sesi', [r.kelas_id]);
  return {
    suratId: r.surat_id,
    lokasi: r.lokasi_file_pdf,
    status: r.status_surat,
    nomor: r.nomor_registrasi,
    tanggalTerbit: r.tanggal_terbit,
    desa: cfg.desa.nama,
    peserta: { nama: r.nama, dusunRw: r.dusun_rw },
    kelas: { nama: r.nama_kelas, jenis: r.jenis_keterampilan, mulai: r.tanggal_mulai, selesai: r.tanggal_selesai },
    jpSesi: sesi.map((x) => x.durasi_jp),
    totalJp: r.total_jp,
    hadir: Number(r.hadir),
    nilai: r.nilai_praktik,
    disahkan: { pada: tanggalDiZona(keDate(r.disahkan_pada), cfg.zonaWaktu), oleh: r.pengesah },
  };
}

/** Lokasi berkas di disk. lokasi_file_pdf hanya nama berkas buatan server (tanpa "/" atau ".."). */
function jalurBerkas(cfg, lokasi) {
  if (!/^[A-Za-z0-9-]+\.pdf$/.test(lokasi)) throw new Error('lokasi_file_pdf tidak valid');
  return path.join(cfg.suratDir, lokasi);
}

/** Buat PDF dan simpan (tulis ke berkas sementara lalu rename, agar unduhan tidak pernah membaca setengah berkas). */
async function tulisBerkas(cfg, data) {
  const pdf = await buatPdfSurat(data);
  const tujuan = jalurBerkas(cfg, data.lokasi);
  await fs.mkdir(cfg.suratDir, { recursive: true });
  const sementara = `${tujuan}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(sementara, pdf);
  await fs.rename(sementara, tujuan);
  return pdf;
}

/** Tulis berkas PDF surat yang baru terbit (sesudah commit). Gagal tulis tidak menggagalkan pengesahan. */
async function tulisBerkasBaru(pool, suratIds, { cfg, log = console }) {
  for (const id of suratIds) {
    try {
      await tulisBerkas(cfg, await dataSurat(pool, id, cfg));
    } catch (err) {
      log.error(`[surat] berkas surat ${id} belum tertulis (dibuat saat diunduh): ${err.message}`);
    }
  }
}

/**
 * Unduh surat oleh Pemuda pemiliknya (UC-08). Pendaftaran orang lain atau yang tidak ada → 403.
 * Kelas yang disahkan sebelum fitur surat ada: surat diterbitkan saat itu juga.
 * @returns {Promise<{ pdf: Buffer, namaBerkas: string, nomor: string }>}
 */
async function unduh(pool, pendaftaranId, { pesertaId, cfg, sekarang }) {
  if (!Number.isSafeInteger(pendaftaranId) || pendaftaranId <= 0) throw galat.bukanMilik();
  const [d] = await pool.query(
    `SELECT d.peserta_id, d.kelas_id, d.status_pendaftaran, e.status_kelulusan, e.disahkan_oleh, h.surat_id
       FROM pendaftaran d
       LEFT JOIN evaluasi_praktik e ON e.pendaftaran_id = d.pendaftaran_id
       LEFT JOIN surat_hasil h ON h.pendaftaran_id = d.pendaftaran_id
      WHERE d.pendaftaran_id = ?`, [pendaftaranId]);
  if (!d || d.peserta_id !== pesertaId) throw galat.bukanMilik();
  if (d.status_pendaftaran !== 'DISETUJUI' || d.status_kelulusan !== 'LULUS' || d.disahkan_oleh === null) throw galat.belumAda();

  let suratId = d.surat_id;
  if (!suratId) {
    await transaksi(pool, async (conn) => {
      await conn.query('SELECT kelas_id FROM kelas_pelatihan WHERE kelas_id = ? FOR UPDATE', [d.kelas_id]);
      await terbitkanKelas(conn, d.kelas_id, { sekarang, cfg });
    });
    const [h] = await pool.query('SELECT surat_id FROM surat_hasil WHERE pendaftaran_id = ?', [pendaftaranId]);
    suratId = h.surat_id;
  }
  const data = await dataSurat(pool, suratId, cfg);
  if (data.status !== 'TERBIT') throw galat.dibatalkan();

  let pdf;
  try {
    pdf = await fs.readFile(jalurBerkas(cfg, data.lokasi));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    pdf = await tulisBerkas(cfg, data);
  }
  return { pdf, namaBerkas: data.lokasi, nomor: data.nomor };
}

module.exports = { terbitkanKelas, tulisBerkasBaru, dataSurat, unduh, AWALAN };
