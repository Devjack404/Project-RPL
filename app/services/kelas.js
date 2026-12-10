// Daftar kelas untuk formulir pendaftaran publik. Tanpa data pribadi.
const { formatTanggal } = require('../lib/waktu');

/** Kelas DIBUKA dan KUOTA_PENUH beserta jumlah peserta DISETUJUI. */
async function kelasPublik(pool) {
  const rows = await pool.query(`
    SELECT k.kelas_id, k.nama_kelas, k.jenis_keterampilan, k.status_kelas, k.kuota_maks,
           k.tanggal_mulai, k.tanggal_selesai,
           (SELECT COUNT(*) FROM pendaftaran p WHERE p.kelas_id = k.kelas_id AND p.status_pendaftaran = 'DISETUJUI') AS disetujui
      FROM kelas_pelatihan k
     WHERE k.status_kelas IN ('DIBUKA', 'KUOTA_PENUH')
     ORDER BY k.tanggal_mulai, k.kelas_id`);
  return rows.map((k) => ({
    id: k.kelas_id,
    nama: k.nama_kelas,
    jenis: k.jenis_keterampilan,
    status: k.status_kelas,
    kuota: k.kuota_maks,
    disetujui: Number(k.disetujui),
    tanggal_mulai: k.tanggal_mulai,
    tanggal_selesai: k.tanggal_selesai,
    mulai: formatTanggal(k.tanggal_mulai),
    selesai: formatTanggal(k.tanggal_selesai),
  }));
}

module.exports = { kelasPublik };
