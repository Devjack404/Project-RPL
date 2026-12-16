// Akses Pemuda (REQ-F06, UC-01 dan UC-08): login dengan kode peserta + PIN 6 digit, lalu melihat data
// milik sendiri saja: status pendaftaran, alasan penolakan, riwayat presensi, nilai, kelulusan, dan surat.
// Pemeriksaan pemilik di setiap permintaan (cegah IDOR, G1 5.4). NIK dan tanggal lahir tidak pernah dibaca di sini.
const { AppError } = require('../lib/galat');
const { cocokRahasia, cocokTiruan } = require('../lib/keamanan');
const { JUMLAH_SESI, tentukanStatus } = require('../lib/kelulusan');
const { formatWaktu, formatTanggal, formatTanggalPendek } = require('../lib/waktu');
const { keDate } = require('../db/pool');

const POLA_KODE = /^DM-[A-Z0-9]{6}$/;

/** "dm-7k3q9p", " DM 7K3Q9P " atau "7K3Q9P" → "DM-7K3Q9P"; null bila bentuknya salah. */
function bacaKode(isian) {
  if (typeof isian !== 'string') return null;
  let k = isian.toUpperCase().replace(/[\s_]+/g, '');
  if (/^[A-Z0-9]{6}$/.test(k)) k = 'DM-' + k;
  if (/^DM[A-Z0-9]{6}$/.test(k)) k = 'DM-' + k.slice(2);
  return POLA_KODE.test(k) ? k : null;
}

/**
 * Periksa kode + PIN. Waktu jawaban sama untuk kode yang tidak ada (hash tiruan).
 * @returns {Promise<{ id: number, nama: string, kode: string } | null>}
 */
async function periksaMasuk(pool, kode, pin) {
  const [p] = await pool.query('SELECT peserta_id, nama, kode_peserta, pin_hash FROM peserta WHERE kode_peserta = ?', [kode]);
  const cocok = p ? await cocokRahasia(pin, p.pin_hash) : await cocokTiruan(pin);
  return cocok ? { id: p.peserta_id, nama: p.nama, kode: p.kode_peserta } : null;
}

/** Muat Pemuda dari sesi di setiap permintaan (req.peserta), terpisah dari akun staf (req.pengguna). */
function muatPeserta(pool) {
  return async (req, res, next) => {
    req.peserta = null;
    const id = req.session && req.session.pesertaId;
    if (!id) return next();
    try {
      const [p] = await pool.query('SELECT peserta_id, nama, kode_peserta FROM peserta WHERE peserta_id = ?', [id]);
      if (p) req.peserta = { id: p.peserta_id, nama: p.nama, kode: p.kode_peserta };
      else delete req.session.pesertaId;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function wajibPemuda(req, res, next) {
  if (req.peserta) return next();
  return next(new AppError(401, 'ERR_UNAUTHORIZED_SESSION', 'Sesi habis. Masuk lagi dengan kode peserta dan PIN.'));
}

const galatBukanMilik = () => new AppError(403, 'ERR_FORBIDDEN_OWNER', 'Data ini bukan milik Anda.');

/**
 * Semua pendaftaran milik satu peserta, terbaru dulu, lengkap dengan presensi 10 sesi, nilai, hasil, dan surat.
 * Hasil kelulusan hanya ditampilkan sebagai keputusan bila sudah disahkan (REQ-D02).
 */
async function daftarMilik(pool, pesertaId, { cfg, sekarang }) {
  const rows = await pool.query(
    `SELECT d.pendaftaran_id, d.created_at, d.status_pendaftaran, d.diputuskan_oleh, d.diputuskan_pada, d.alasan_penolakan,
            k.kelas_id, k.nama_kelas, k.jenis_keterampilan, k.tanggal_mulai, k.tanggal_selesai, k.status_kelas,
            e.nilai_praktik, e.status_kelulusan, e.disahkan_oleh, e.disahkan_pada,
            h.nomor_registrasi, h.tanggal_terbit, h.total_jp, h.status_surat
       FROM pendaftaran d
       JOIN kelas_pelatihan k ON k.kelas_id = d.kelas_id
       LEFT JOIN evaluasi_praktik e ON e.pendaftaran_id = d.pendaftaran_id
       LEFT JOIN surat_hasil h ON h.pendaftaran_id = d.pendaftaran_id
      WHERE d.peserta_id = ?
      ORDER BY d.created_at DESC, d.pendaftaran_id DESC`, [pesertaId]);
  const hasil = [];
  for (const r of rows) hasil.push(await bentukPendaftaran(pool, r, { cfg, sekarang }));
  return hasil;
}

async function bentukPendaftaran(pool, r, { cfg, sekarang }) {
  const diterima = r.status_pendaftaran === 'DISETUJUI';
  const sesiRows = diterima ? await pool.query(
    `SELECT x.nomor_sesi, x.waktu_mulai, x.durasi_jp, p.status_hadir
       FROM sesi_pelatihan x
       LEFT JOIN presensi p ON p.sesi_id = x.sesi_id AND p.pendaftaran_id = ?
      WHERE x.kelas_id = ? ORDER BY x.nomor_sesi`, [r.pendaftaran_id, r.kelas_id]) : [];
  const presensi = sesiRows.map((s) => {
    const mulai = keDate(s.waktu_mulai);
    return { nomor_sesi: s.nomor_sesi, tanggal: formatTanggalPendek(mulai, cfg.zonaWaktu), sudah_mulai: mulai <= sekarang,
      jp: s.durasi_jp, status_hadir: s.status_hadir || null };
  });
  const tercatat = presensi.filter((p) => p.status_hadir).length;
  const hadir = presensi.filter((p) => p.status_hadir === 'HADIR').length;
  const nilai = r.nilai_praktik ?? null;
  const sah = r.disahkan_oleh !== null && r.disahkan_oleh !== undefined;

  // Hasil: keputusan sah, atau "menunggu pengesahan" bila data sudah lengkap tetapi belum disahkan.
  let hasilKode = null;
  if (sah) hasilKode = r.status_kelulusan;
  else if (diterima && tentukanStatus({ sesiTercatat: tercatat, hadir, nilai }) !== 'BELUM_DAPAT_DIEVALUASI') hasilKode = 'MENUNGGU_PENGESAHAN';

  const lulusSah = sah && r.status_kelulusan === 'LULUS';
  return {
    pendaftaran_id: r.pendaftaran_id,
    kelas: {
      nama: r.nama_kelas,
      jenis_keterampilan: r.jenis_keterampilan,
      tanggal_mulai: formatTanggal(r.tanggal_mulai),
      tanggal_selesai: formatTanggal(r.tanggal_selesai),
      status_kelas: r.status_kelas,
    },
    didaftarkan_pada: formatWaktu(keDate(r.created_at), cfg.zonaWaktu),
    status_pendaftaran: r.status_pendaftaran,
    alasan_penolakan: r.status_pendaftaran === 'DITOLAK' ? r.alasan_penolakan : null,
    // Nama Selektor tidak ditampilkan ke pendaftar; cukup peran atau "Sistem" (tolak otomatis kuota penuh).
    diputuskan: r.diputuskan_pada ? {
      oleh: r.diputuskan_oleh === null ? 'Sistem' : 'Selektor',
      pada: formatWaktu(keDate(r.diputuskan_pada), cfg.zonaWaktu),
    } : null,
    presensi,
    hadir,
    sesi_tercatat: tercatat,
    jumlah_sesi: JUMLAH_SESI,
    nilai_praktik: nilai,
    hasil: hasilKode,
    disahkan_pada: sah ? formatWaktu(keDate(r.disahkan_pada), cfg.zonaWaktu) : null,
    // REQ-F08: mundur boleh saat DIAJUKAN atau DISETUJUI dan kelas belum SELESAI (G2 state Pendaftaran);
    // tidak lagi setelah hasilnya disahkan (hasil sah dan surat menempel pada pendaftaran yang DISETUJUI).
    boleh_mundur: ['DIAJUKAN', 'DISETUJUI'].includes(r.status_pendaftaran) && r.status_kelas !== 'SELESAI' && !sah,
    surat: lulusSah ? {
      // Surat terbit lewat tombol "Terbitkan surat" Pengurus inti (G2 Gambar 6.7); sebelum itu belum ada nomor.
      terbit: Boolean(r.nomor_registrasi),
      tersedia: Boolean(r.nomor_registrasi) && r.status_surat !== 'DIBATALKAN',
      nomor_registrasi: r.nomor_registrasi || null,
      total_jp: r.total_jp ?? presensi.reduce((t, p) => t + p.jp, 0),
      tanggal_terbit: r.tanggal_terbit ? formatTanggal(r.tanggal_terbit) : null,
      status_surat: r.status_surat || null,
      unduh: `/pemuda/surat/${r.pendaftaran_id}`,
    } : null,
  };
}

/** Satu pendaftaran milik peserta ini. Milik orang lain atau tidak ada → 403 (jawaban sama, tidak membocorkan keberadaan). */
async function satuMilik(pool, pesertaId, pendaftaranId, { cfg, sekarang }) {
  if (!Number.isSafeInteger(pendaftaranId) || pendaftaranId <= 0) throw galatBukanMilik();
  const [milik] = await pool.query('SELECT peserta_id FROM pendaftaran WHERE pendaftaran_id = ?', [pendaftaranId]);
  if (!milik || milik.peserta_id !== pesertaId) throw galatBukanMilik();
  const semua = await daftarMilik(pool, pesertaId, { cfg, sekarang });
  return semua.find((x) => x.pendaftaran_id === pendaftaranId);
}

module.exports = { bacaKode, periksaMasuk, muatPeserta, wajibPemuda, daftarMilik, satuMilik, galatBukanMilik };
