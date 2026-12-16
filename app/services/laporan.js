// Laporan ringkas kegiatan (REQ-F07, UC-09, P-4) · Pengurus inti. Sengaja prosedural (G2 6.1, 6.7 no. 13):
// satu query rekap per kelas (COUNT, SUM, GROUP BY), tanpa kelas domain. Tidak memuat NIK, utuh maupun samaran
// (kriteria 1), dan setiap angka dihitung langsung dari tabel (kriteria 2).
const { JUMLAH_SESI } = require('../lib/kelulusan');
const { formatTanggal, formatWaktu } = require('../lib/waktu');

/** Kelas yang bisa dilaporkan: semua kelas yang sudah dibuka (prasyarat "kelas sudah punya data"). */
async function daftarKelas(pool) {
  const rows = await pool.query(
    `SELECT kelas_id, nama_kelas, status_kelas FROM kelas_pelatihan
      WHERE status_kelas <> 'DRAF' ORDER BY tanggal_mulai DESC, kelas_id DESC`);
  return rows.map((k) => ({ id: k.kelas_id, nama: k.nama_kelas, status: k.status_kelas }));
}

/**
 * Rekap satu kelas: pendaftar, disetujui, ditolak, mundur, rata-rata kehadiran, lulus, tidak lulus.
 * Lulus/tidak lulus hanya dari hasil yang sudah disahkan (P-3.4); sisanya "belum disahkan".
 * Rata-rata kehadiran = jumlah HADIR peserta diterima ÷ (peserta diterima × 10 sesi).
 * @returns {Promise<object|null>}
 */
async function rekapKelas(pool, kelasId, { cfg, sekarang }) {
  if (!Number.isSafeInteger(kelasId) || kelasId <= 0) return null;
  const [k] = await pool.query(
    `SELECT k.kelas_id, k.nama_kelas, k.jenis_keterampilan, k.status_kelas, k.kuota_maks, k.tanggal_mulai, k.tanggal_selesai,
            u.nama AS instruktur
       FROM kelas_pelatihan k JOIN pengguna u ON u.pengguna_id = k.instruktur_id
      WHERE k.kelas_id = ? AND k.status_kelas <> 'DRAF'`, [kelasId]);
  if (!k) return null;

  const [d] = await pool.query(
    `SELECT COUNT(*) AS pendaftar,
            COALESCE(SUM(status_pendaftaran = 'DISETUJUI'), 0) AS disetujui,
            COALESCE(SUM(status_pendaftaran = 'DITOLAK'), 0) AS ditolak,
            COALESCE(SUM(status_pendaftaran = 'MENGUNDURKAN_DIRI'), 0) AS mundur,
            COALESCE(SUM(status_pendaftaran = 'DIAJUKAN'), 0) AS menunggu
       FROM pendaftaran WHERE kelas_id = ?`, [kelasId]);
  const [h] = await pool.query(
    `SELECT COALESCE(SUM(p.status_hadir = 'HADIR'), 0) AS hadir, COUNT(p.presensi_id) AS tercatat
       FROM pendaftaran d JOIN presensi p ON p.pendaftaran_id = d.pendaftaran_id
      WHERE d.kelas_id = ? AND d.status_pendaftaran = 'DISETUJUI'`, [kelasId]);
  const [e] = await pool.query(
    `SELECT COALESCE(SUM(e.disahkan_oleh IS NOT NULL AND e.status_kelulusan = 'LULUS'), 0) AS lulus,
            COALESCE(SUM(e.disahkan_oleh IS NOT NULL AND e.status_kelulusan = 'TIDAK_LULUS'), 0) AS tidak_lulus
       FROM pendaftaran d JOIN evaluasi_praktik e ON e.pendaftaran_id = d.pendaftaran_id
      WHERE d.kelas_id = ? AND d.status_pendaftaran = 'DISETUJUI'`, [kelasId]);

  const disetujui = Number(d.disetujui);
  const hadir = Number(h.hadir);
  const lulus = Number(e.lulus);
  const tidakLulus = Number(e.tidak_lulus);
  const kapasitas = disetujui * JUMLAH_SESI;
  return {
    kelas: {
      id: k.kelas_id, nama: k.nama_kelas, jenis: k.jenis_keterampilan, status: k.status_kelas, kuota: k.kuota_maks,
      mulai: formatTanggal(k.tanggal_mulai), selesai: formatTanggal(k.tanggal_selesai), instruktur: k.instruktur,
    },
    pendaftar: Number(d.pendaftar),
    disetujui,
    ditolak: Number(d.ditolak),
    mundur: Number(d.mundur),
    menunggu: Number(d.menunggu),
    kehadiran: {
      hadir,
      tercatat: Number(h.tercatat),
      // Persen dengan satu desimal; null bila belum ada peserta diterima.
      persen: kapasitas ? Math.round((hadir / kapasitas) * 1000) / 10 : null,
      rataSesi: disetujui ? Math.round((hadir / disetujui) * 10) / 10 : null,
    },
    lulus,
    tidakLulus,
    belumSah: disetujui - lulus - tidakLulus,
    dibuat: formatWaktu(sekarang, cfg.zonaWaktu),
  };
}

module.exports = { daftarKelas, rekapKelas };
