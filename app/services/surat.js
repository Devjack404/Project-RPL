// P-4 Terbitkan Surat (REQ-D06, E-08 SURAT_HASIL, REQ-D05) · PembuatSurat di G2.
// Surat terbit saat Pengurus inti menekan "Terbitkan surat" (G2 Gambar 6.7, 6.7 no. 6), hanya untuk peserta
// yang hasilnya sudah disahkan LULUS. Nomor registrasi urut per tahun: SKHP/DM/2026/0001. Total JP = jumlah
// durasi_jp 10 sesi kelas. Setiap penerbitan dicatat di audit_log atas nama Pengurus inti (tanpa NIK).
// Pembatalan (SuratHasil.batalkan(pengurus, alasan) di G2 Gambar 6.1): TERBIT → DIBATALKAN, alasan masuk audit_log.
// Berkas PDF ditulis ke cfg.suratDir sesudah transaksi; bila hilang, dibuat ulang dari basis data saat dibuka.
const fs = require('node:fs/promises');
const path = require('node:path');
const { AppError } = require('../lib/galat');
const { JUMLAH_SESI } = require('../lib/kelulusan');
const { tanggalDiZona, formatTanggal, formatWaktu } = require('../lib/waktu');
const { buatPdfSurat, namaBerkas } = require('../lib/surat-pdf');
const { transaksi, keSql, keDate } = require('../db/pool');

const AWALAN = 'SKHP/DM';

const galat = {
  bukanMilik: () => new AppError(403, 'ERR_FORBIDDEN_OWNER', 'Data ini bukan milik Anda.'),
  belumAda: () => new AppError(409, 'ERR_LETTER_NOT_AVAILABLE',
    'Surat hanya untuk peserta yang dinyatakan Lulus dan hasilnya sudah disahkan Pengurus inti.'),
  belumTerbit: () => new AppError(409, 'ERR_LETTER_NOT_ISSUED',
    'Hasil sudah disahkan Lulus, tetapi surat belum diterbitkan Pengurus inti. Coba lagi nanti.'),
  sudahTerbit: () => new AppError(409, 'ERR_LETTER_ALREADY_ISSUED', 'Surat untuk peserta ini sudah diterbitkan.'),
  dibatalkan: () => new AppError(409, 'ERR_LETTER_REVOKED', 'Surat ini sudah dibatalkan. Hubungi Pengurus inti.'),
  sudahBatal: () => new AppError(409, 'ERR_LETTER_REVOKED', 'Surat ini sudah dibatalkan sebelumnya.'),
  // E-08: satu pendaftaran paling banyak satu surat (UNIQUE), jadi surat yang dibatalkan tidak diganti surat baru.
  tidakTerbitUlang: () => new AppError(409, 'ERR_LETTER_REVOKED',
    'Surat peserta ini sudah dibatalkan dan tidak bisa diterbitkan ulang.'),
  suratTidakAda: () => new AppError(404, 'ERR_NOT_FOUND', 'Surat tidak ditemukan.'),
  alasanWajib: () => new AppError(422, 'ERR_REASON_MANDATORY', 'Alasan pembatalan wajib diisi.', { field: 'alasan' }),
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

const galatTidakAda = () => new AppError(404, 'ERR_NOT_FOUND', 'Pendaftaran tidak ditemukan.');

/**
 * PembuatSurat.terbitkan(p) · POST /api/v1/surat · Pengurus inti (REQ-D06, G2 Gambar 6.7 "opt LULUS", 6.7 no. 6).
 * Hanya bila EvaluasiPraktik.bolehDiberiSurat(): sudah disahkan dan LULUS. Nomor urut per tahun, total JP = jumlah
 * durasi_jp 10 sesi, audit TERBITKAN_SURAT atas nama Pengurus inti. Berkas PDF ditulis sesudah transaksi.
 * @returns {Promise<{ surat_id: number, pendaftaran_id: number, nomor_registrasi: string, tanggal_terbit: string, total_jp: number }>}
 */
async function terbitkan(pool, body, { pelaku, sekarang, cfg, log = console }) {
  const b = body && typeof body === 'object' ? body : {};
  const pendaftaranId = b.pendaftaran_id;
  if (!Number.isSafeInteger(pendaftaranId) || pendaftaranId <= 0) {
    throw new AppError(400, 'ERR_VALIDATION', 'pendaftaran_id wajib berupa angka.', { field: 'pendaftaran_id' });
  }
  const cari = await pool.query('SELECT kelas_id FROM pendaftaran WHERE pendaftaran_id = ?', [pendaftaranId]);
  if (!cari.length) throw galatTidakAda();
  const kelasId = cari[0].kelas_id;

  const hasil = await transaksi(pool, async (conn) => {
    // Urutan kunci sama dengan pengesahan: baris kelas dulu.
    await conn.query('SELECT kelas_id FROM kelas_pelatihan WHERE kelas_id = ? FOR UPDATE', [kelasId]);
    const [d] = await conn.query(
      `SELECT d.status_pendaftaran, e.status_kelulusan, e.disahkan_oleh, h.surat_id, h.status_surat
         FROM pendaftaran d
         LEFT JOIN evaluasi_praktik e ON e.pendaftaran_id = d.pendaftaran_id
         LEFT JOIN surat_hasil h ON h.pendaftaran_id = d.pendaftaran_id
        WHERE d.pendaftaran_id = ?`, [pendaftaranId]);
    if (d.surat_id) throw d.status_surat === 'DIBATALKAN' ? galat.tidakTerbitUlang() : galat.sudahTerbit();
    if (d.status_pendaftaran !== 'DISETUJUI' || d.status_kelulusan !== 'LULUS' || d.disahkan_oleh === null) throw galat.belumAda();

    const [jp] = await conn.query(
      'SELECT COUNT(*) AS n, COALESCE(SUM(durasi_jp), 0) AS total FROM sesi_pelatihan WHERE kelas_id = ?', [kelasId]);
    if (Number(jp.n) !== JUMLAH_SESI) throw galat.sesiTidakLengkap();
    const totalJp = Number(jp.total);

    const tanggal = tanggalDiZona(sekarang, cfg.zonaWaktu);
    const tahun = tanggal.slice(0, 4);
    const nomor = `${AWALAN}/${tahun}/${String(await urutTerakhir(conn, tahun) + 1).padStart(4, '0')}`;
    const r = await conn.query(
      `INSERT INTO surat_hasil (pendaftaran_id, nomor_registrasi, tanggal_terbit, total_jp, lokasi_file_pdf, status_surat)
       VALUES (?, ?, ?, ?, ?, 'TERBIT')`, [pendaftaranId, nomor, tanggal, totalJp, namaBerkas(nomor)]);
    await conn.query(
      `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
       VALUES ('STAF', ?, 'SURAT_HASIL', ?, 'TERBITKAN_SURAT', NULL, 'TERBIT', ?, ?)`,
      [pelaku.id, r.insertId, `${nomor}; total ${totalJp} JP dari ${JUMLAH_SESI} sesi`, keSql(sekarang)]);
    return { surat_id: Number(r.insertId), pendaftaran_id: pendaftaranId, nomor_registrasi: nomor, tanggal_terbit: tanggal, total_jp: totalJp };
  });

  // Gagal menulis berkas tidak menggagalkan penerbitan: PDF dibuat ulang dari basis data saat dibuka.
  try {
    await tulisBerkas(cfg, await dataSurat(pool, hasil.surat_id, cfg));
  } catch (err) {
    log.error(`[surat] berkas surat ${hasil.surat_id} belum tertulis (dibuat saat dibuka): ${err.message}`);
  }
  return hasil;
}

/** Alasan pembatalan: wajib, ≤ 255 karakter, tanpa NIK (REQ-D05 kriteria 3). */
function bacaAlasan(body) {
  const mentah = body && typeof body === 'object' ? body.alasan : undefined;
  const alasan = typeof mentah === 'string' ? mentah.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  if (!alasan) throw galat.alasanWajib();
  if (alasan.length > 255) throw new AppError(400, 'ERR_VALIDATION', 'Alasan paling banyak 255 karakter.', { field: 'alasan' });
  if (/\d{16}/.test(alasan.replace(/[\s.-]/g, ''))) throw new AppError(400, 'ERR_VALIDATION', 'Alasan tidak boleh memuat NIK.', { field: 'alasan' });
  return alasan;
}

/**
 * SuratHasil.batalkan(pengurus, alasan) · POST /api/v1/surat/{surat_id}/pembatalan · Pengurus inti (G2 Gambar 6.1).
 * TERBIT → DIBATALKAN, final. Baris surat, nomor registrasi, dan berkas PDF tetap disimpan sebagai arsip, tetapi PDF
 * tidak bisa dibuka lagi (bukaPdf). Alasan hanya dicatat di audit BATALKAN_SURAT karena E-08 tidak punya kolom alasan.
 * @returns {Promise<{ surat_id: number, pendaftaran_id: number, nomor_registrasi: string, status_surat: 'DIBATALKAN' }>}
 */
async function batalkan(pool, suratId, body, { pelaku, sekarang }) {
  if (!Number.isSafeInteger(suratId) || suratId <= 0) throw galat.suratTidakAda();
  const alasan = bacaAlasan(body);
  return transaksi(pool, async (conn) => {
    // Kunci baris surat: dua pembatalan bersamaan hanya satu yang berhasil dan tercatat.
    const [h] = await conn.query(
      'SELECT pendaftaran_id, nomor_registrasi, status_surat FROM surat_hasil WHERE surat_id = ? FOR UPDATE', [suratId]);
    if (!h) throw galat.suratTidakAda();
    if (h.status_surat !== 'TERBIT') throw galat.sudahBatal();
    await conn.query("UPDATE surat_hasil SET status_surat = 'DIBATALKAN' WHERE surat_id = ?", [suratId]);
    await conn.query(
      `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
       VALUES ('STAF', ?, 'SURAT_HASIL', ?, 'BATALKAN_SURAT', 'TERBIT', 'DIBATALKAN', ?, ?)`,
      [pelaku.id, suratId, alasan, keSql(sekarang)]);
    return { surat_id: suratId, pendaftaran_id: h.pendaftaran_id, nomor_registrasi: h.nomor_registrasi, status_surat: 'DIBATALKAN' };
  });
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
    penyelenggara: { nama: cfg.desa.karangTaruna, alamat: cfg.desa.alamat, vin: cfg.desa.vin },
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

/** Baca PDF dari disk; bila berkas hilang, buat ulang dari basis data. */
async function bacaPdf(cfg, data) {
  try {
    return await fs.readFile(jalurBerkas(cfg, data.lokasi));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return tulisBerkas(cfg, data);
  }
}

/**
 * GET /api/v1/surat/{surat_id}/pdf (G2 Gambar 6.3): Pemuda pemilik, atau Pengurus inti (matriks G1 5.3 UC-08 "Lihat").
 * Surat orang lain atau yang tidak ada → 403 untuk Pemuda (jawaban sama, tidak membocorkan keberadaan), 404 untuk Pengurus.
 * @param {{ pesertaId?: number, staf?: boolean }} akses
 * @returns {Promise<{ pdf: Buffer, namaBerkas: string, nomor: string }>}
 */
async function bukaPdf(pool, suratId, { pesertaId = null, staf = false, cfg }) {
  const valid = Number.isSafeInteger(suratId) && suratId > 0;
  const [r] = valid ? await pool.query(
    `SELECT d.peserta_id FROM surat_hasil h JOIN pendaftaran d ON d.pendaftaran_id = h.pendaftaran_id WHERE h.surat_id = ?`, [suratId]) : [];
  if (!staf && (!r || r.peserta_id !== pesertaId)) throw galat.bukanMilik();
  if (!r) throw galat.suratTidakAda();
  const data = await dataSurat(pool, suratId, cfg);
  if (data.status !== 'TERBIT') throw galat.dibatalkan();
  return { pdf: await bacaPdf(cfg, data), namaBerkas: data.lokasi, nomor: data.nomor };
}

/**
 * Surat milik satu pendaftaran Pemuda (halaman /pemuda/surat/{pendaftaran_id}). Pendaftaran orang lain atau
 * yang tidak ada → 403. Belum LULUS sah → 409; LULUS sah tetapi belum diterbitkan → 409 ERR_LETTER_NOT_ISSUED.
 */
async function suratPendaftaran(pool, pendaftaranId, { pesertaId, cfg }) {
  if (!Number.isSafeInteger(pendaftaranId) || pendaftaranId <= 0) throw galat.bukanMilik();
  const [d] = await pool.query(
    `SELECT d.peserta_id, d.status_pendaftaran, e.status_kelulusan, e.disahkan_oleh, h.surat_id
       FROM pendaftaran d
       LEFT JOIN evaluasi_praktik e ON e.pendaftaran_id = d.pendaftaran_id
       LEFT JOIN surat_hasil h ON h.pendaftaran_id = d.pendaftaran_id
      WHERE d.pendaftaran_id = ?`, [pendaftaranId]);
  if (!d || d.peserta_id !== pesertaId) throw galat.bukanMilik();
  if (d.status_pendaftaran !== 'DISETUJUI' || d.status_kelulusan !== 'LULUS' || d.disahkan_oleh === null) throw galat.belumAda();
  if (!d.surat_id) throw galat.belumTerbit();
  return bukaPdf(pool, d.surat_id, { pesertaId, cfg });
}

/**
 * Daftar surat untuk halaman Surat Pengurus inti: peserta LULUS yang sudah sah, terbit maupun belum.
 * Tanpa NIK. `kelasId` opsional.
 */
async function daftar(pool, { kelasId = null, cfg }) {
  const rows = await pool.query(
    `SELECT d.pendaftaran_id, s.nama, s.kode_peserta, k.kelas_id, k.nama_kelas, e.disahkan_pada,
            h.surat_id, h.nomor_registrasi, h.tanggal_terbit, h.total_jp, h.status_surat
       FROM pendaftaran d
       JOIN peserta s ON s.peserta_id = d.peserta_id
       JOIN kelas_pelatihan k ON k.kelas_id = d.kelas_id
       JOIN evaluasi_praktik e ON e.pendaftaran_id = d.pendaftaran_id
       LEFT JOIN surat_hasil h ON h.pendaftaran_id = d.pendaftaran_id
      WHERE d.status_pendaftaran = 'DISETUJUI' AND e.status_kelulusan = 'LULUS' AND e.disahkan_oleh IS NOT NULL
        ${kelasId ? 'AND d.kelas_id = ?' : ''}
      ORDER BY h.surat_id IS NOT NULL, h.nomor_registrasi DESC, k.nama_kelas, s.nama`, kelasId ? [kelasId] : []);
  const kelas = await pool.query(
    `SELECT DISTINCT k.kelas_id, k.nama_kelas FROM kelas_pelatihan k
       JOIN pendaftaran d ON d.kelas_id = k.kelas_id
       JOIN evaluasi_praktik e ON e.pendaftaran_id = d.pendaftaran_id
      WHERE e.status_kelulusan = 'LULUS' AND e.disahkan_oleh IS NOT NULL
      ORDER BY k.nama_kelas`);
  return {
    kelasId,
    kelas: kelas.map((k) => ({ id: k.kelas_id, nama: k.nama_kelas })),
    surat: rows.map((r) => ({
      pendaftaranId: r.pendaftaran_id,
      nama: r.nama,
      kode: r.kode_peserta,
      kelas: r.nama_kelas,
      disahkan: formatWaktu(keDate(r.disahkan_pada), cfg.zonaWaktu),
      terbit: r.surat_id ? {
        id: r.surat_id, nomor: r.nomor_registrasi, tanggal: formatTanggal(r.tanggal_terbit), totalJp: r.total_jp, status: r.status_surat,
      } : null,
    })),
  };
}

module.exports = { terbitkan, batalkan, bukaPdf, suratPendaftaran, daftar, dataSurat, AWALAN };
