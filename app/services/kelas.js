// Daftar kelas untuk calon peserta (publik; matriks G1 5.3: Pemuda "Lihat (kelas dibuka)"). Tanpa data pribadi peserta.
const { formatTanggal } = require('../lib/waktu');

const KOLOM = `
    k.kelas_id, k.nama_kelas, k.jenis_keterampilan, k.status_kelas, k.kuota_maks,
    k.tanggal_mulai, k.tanggal_selesai, u.nama AS instruktur,
    (SELECT COUNT(*) FROM pendaftaran p WHERE p.kelas_id = k.kelas_id AND p.status_pendaftaran = 'DISETUJUI') AS disetujui,
    (SELECT COUNT(*) FROM sesi_pelatihan s WHERE s.kelas_id = k.kelas_id) AS jumlah_sesi,
    (SELECT COALESCE(SUM(s.durasi_jp), 0) FROM sesi_pelatihan s WHERE s.kelas_id = k.kelas_id) AS total_jp`;

function bentuk(k) {
  const kuota = k.kuota_maks;
  const disetujui = Number(k.disetujui);
  return {
    id: k.kelas_id,
    nama: k.nama_kelas,
    jenis: k.jenis_keterampilan,
    status: k.status_kelas,
    kuota,
    disetujui,
    // Kelas KUOTA_PENUH dianggap tanpa sisa walau jumlah DISETUJUI di data contoh belum sama dengan kuota.
    sisa: k.status_kelas === 'DIBUKA' ? Math.max(kuota - disetujui, 0) : 0,
    instruktur: k.instruktur,
    jumlahSesi: Number(k.jumlah_sesi),
    totalJp: Number(k.total_jp),
    tanggal_mulai: k.tanggal_mulai,
    tanggal_selesai: k.tanggal_selesai,
    mulai: formatTanggal(k.tanggal_mulai),
    selesai: formatTanggal(k.tanggal_selesai),
  };
}

/** Kelas DIBUKA dan KUOTA_PENUH beserta jumlah peserta DISETUJUI. */
async function kelasPublik(pool) {
  const rows = await pool.query(`
    SELECT ${KOLOM}
      FROM kelas_pelatihan k JOIN pengguna u ON u.pengguna_id = k.instruktur_id
     WHERE k.status_kelas IN ('DIBUKA', 'KUOTA_PENUH')
     ORDER BY k.tanggal_mulai, k.kelas_id`);
  return rows.map(bentuk);
}

module.exports = { kelasPublik };
