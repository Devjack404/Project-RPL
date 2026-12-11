// Daftar dan detail kelas untuk calon peserta (publik). Tanpa data pribadi peserta.
// Dashboard pilih kelas dan halaman silabus: keputusan sementara di luar G1 (README "Keputusan sementara",
// 12 Des 2026). Topik sesi = sesi_pelatihan.keterangan (sudah ada di G1); deskripsi = kolom opsional baru.
const { formatTanggal, formatTanggalPendek } = require('../lib/waktu');
const { keDate } = require('../db/pool');

const KOLOM = `
    k.kelas_id, k.nama_kelas, k.jenis_keterampilan, k.deskripsi, k.status_kelas, k.kuota_maks,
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
    deskripsi: k.deskripsi || '',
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

const fmtJam = (d, zona) => new Intl.DateTimeFormat('id-ID', { timeZone: zona, hour: '2-digit', minute: '2-digit' }).format(d);
const fmtHari = (d, zona) => new Intl.DateTimeFormat('id-ID', { timeZone: zona, weekday: 'long' }).format(d);

/**
 * Detail satu kelas publik + silabus 10 sesi (tanggal, jam, JP, topik). Hanya kelas DIBUKA atau KUOTA_PENUH;
 * kelas DRAF, BERJALAN, dan SELESAI tidak tampil (null → 404).
 */
async function detailKelas(pool, id, { cfg }) {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const [k] = await pool.query(`
    SELECT ${KOLOM}
      FROM kelas_pelatihan k JOIN pengguna u ON u.pengguna_id = k.instruktur_id
     WHERE k.kelas_id = ? AND k.status_kelas IN ('DIBUKA', 'KUOTA_PENUH')`, [id]);
  if (!k) return null;
  const zona = cfg.zonaWaktu;
  const singkat = { 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT' }[zona] || zona;
  const sesi = (await pool.query(
    `SELECT nomor_sesi, waktu_mulai, waktu_selesai, durasi_jp, keterangan FROM sesi_pelatihan
      WHERE kelas_id = ? ORDER BY nomor_sesi`, [id])).map((s) => {
    const mulai = keDate(s.waktu_mulai);
    const selesai = keDate(s.waktu_selesai);
    return {
      nomor: s.nomor_sesi,
      topik: s.keterangan || '',
      hari: fmtHari(mulai, zona),
      tanggal: formatTanggalPendek(mulai, zona),
      jam: `${fmtJam(mulai, zona)}–${fmtJam(selesai, zona)} ${singkat}`,
      jp: s.durasi_jp,
    };
  });
  // Ringkasan jadwal rutin: "Selasa dan Kamis" + jam bila semua sesi berjam sama.
  const hari = [...new Set(sesi.map((s) => s.hari))];
  const jamSama = sesi.length && sesi.every((s) => s.jam === sesi[0].jam) ? sesi[0].jam : '';
  const hariRutin = hari.length <= 3 ? hari.join(hari.length === 2 ? ' dan ' : ', ') : 'Jadwal berganti';
  return { ...bentuk(k), sesi, hariRutin, jamRutin: jamSama };
}

module.exports = { kelasPublik, detailKelas };
