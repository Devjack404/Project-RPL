// P-3.2 Input Nilai Praktik (REQ-F04), P-3.3 Tentukan Status Kelulusan dan P-3.4 Pengesahan (REQ-D02), audit (REQ-D05).
// Semua penulisan (nilai, pengesahan, dan juga presensi di services/presensi.js) mengunci baris kelas dulu
// (SELECT ... FOR UPDATE), jadi nilai tidak bisa berubah di tengah pengesahan. Data hanya nama peserta (REQ-N01).
const crypto = require('node:crypto');
const { AppError } = require('../lib/galat');
const aturan = require('../lib/kelulusan');
const { status: label } = require('../lib/labels');
const { formatWaktu, formatSesi } = require('../lib/waktu');
const { transaksi, keSql, keDate } = require('../db/pool');
const surat = require('./surat');

// Kelas yang sudah mulai berjalan; nilai dan pengesahan hanya untuk kelas ini.
const STATUS_KELAS_DINILAI = ['BERJALAN', 'SELESAI'];

const galat = {
  tidakAda: () => new AppError(404, 'ERR_NOT_FOUND', 'Peserta tidak ditemukan.'),
  kelasTidakAda: () => new AppError(404, 'ERR_NOT_FOUND', 'Kelas tidak ditemukan.'),
  bukanInstruktur: () => new AppError(403, 'ERR_NOT_CLASS_INSTRUCTOR', 'Anda bukan Instruktur kelas ini.'),
  bukanPeserta: () => new AppError(409, 'ERR_NOT_ACCEPTED_PARTICIPANT', 'Nilai hanya untuk peserta yang diterima di kelas ini.'),
  kelasBelumJalan: () => new AppError(409, 'ERR_CLASS_NOT_RUNNING', 'Nilai dan pengesahan hanya untuk kelas yang sudah berjalan.'),
  sesiAkhirBelum: (jadwal) => new AppError(409, 'ERR_FINAL_SESSION_NOT_STARTED',
    `Nilai uji praktik bisa diisi setelah sesi ke-10 berlangsung${jadwal ? ` (${jadwal})` : ''}.`),
  sudahSah: () => new AppError(409, 'ERR_RESULT_APPROVED', 'Hasil kelas ini sudah disahkan. Nilai tidak bisa diubah lagi.'),
  sudahSahKelas: () => new AppError(409, 'ERR_ALREADY_APPROVED', 'Hasil kelas ini sudah disahkan sebelumnya.'),
  belumLengkap: () => new AppError(409, 'ERR_NOT_EVALUABLE', `${aturan.PESAN.belumLengkap}. Hasil belum bisa disahkan.`),
  tanpaPeserta: () => new AppError(409, 'ERR_NOT_EVALUABLE', 'Belum ada peserta yang diterima di kelas ini.'),
  berubah: () => new AppError(409, 'ERR_DATA_CHANGED',
    'Data presensi atau nilai berubah sejak halaman dibuka. Muat ulang, periksa lagi, lalu sahkan.'),
};

const audit = (conn, { penggunaId, entitas, id, aksi, sebelum = null, sesudah = null, alasan = null, waktu }) => conn.query(
  `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
   VALUES ('STAF', ?, ?, ?, ?, ?, ?, ?, ?)`,
  [penggunaId, entitas, id, aksi, sebelum, sesudah, alasan, waktu],
);

/** Kelas yang boleh dilihat di halaman nilai/kelulusan: Instruktur hanya kelas yang diampu. */
async function daftarKelas(pool, pengguna) {
  const milik = pengguna.peran === 'INSTRUKTUR';
  const rows = await pool.query(
    `SELECT kelas_id, nama_kelas, status_kelas FROM kelas_pelatihan
      WHERE status_kelas IN ('BERJALAN', 'SELESAI') ${milik ? 'AND instruktur_id = ?' : ''}
      ORDER BY tanggal_mulai, kelas_id`, milik ? [pengguna.id] : []);
  return rows.map((k) => ({ id: k.kelas_id, nama: k.nama_kelas, status: k.status_kelas }));
}

/**
 * Rekap evaluasi satu kelas (P-3.3): hitungan presensi 10 sesi yang sudah diterima server, nilai,
 * dan status. Sebelum sah, status dihitung ulang dari data terbaru; sesudah sah, status yang disahkan.
 * @param db pool atau koneksi transaksi (sesudah kunci kelas)
 */
async function rekap(db, kelasId, { cfg, sekarang }) {
  const [k] = await db.query(
    `SELECT k.kelas_id, k.nama_kelas, k.status_kelas, k.instruktur_id, u.nama AS instruktur,
            s.waktu_mulai AS sesi10_mulai, s.waktu_selesai AS sesi10_selesai
       FROM kelas_pelatihan k
       JOIN pengguna u ON u.pengguna_id = k.instruktur_id
       LEFT JOIN sesi_pelatihan s ON s.kelas_id = k.kelas_id AND s.nomor_sesi = ?
      WHERE k.kelas_id = ?`, [aturan.JUMLAH_SESI, kelasId]);
  if (!k) return null;

  const rows = await db.query(
    `SELECT d.pendaftaran_id, s.nama,
            (SELECT COUNT(*) FROM presensi p JOIN sesi_pelatihan x ON x.sesi_id = p.sesi_id
              WHERE p.pendaftaran_id = d.pendaftaran_id AND x.kelas_id = d.kelas_id) AS tercatat,
            (SELECT COUNT(*) FROM presensi p JOIN sesi_pelatihan x ON x.sesi_id = p.sesi_id
              WHERE p.pendaftaran_id = d.pendaftaran_id AND x.kelas_id = d.kelas_id AND p.status_hadir = 'HADIR') AS hadir,
            (SELECT COUNT(*) FROM presensi p JOIN sesi_pelatihan x ON x.sesi_id = p.sesi_id
              WHERE p.pendaftaran_id = d.pendaftaran_id AND x.kelas_id = d.kelas_id AND p.status_hadir = 'IZIN') AS izin,
            e.evaluasi_id, e.nilai_praktik, e.status_kelulusan, e.disahkan_oleh, e.disahkan_pada, g.nama AS pengesah
       FROM pendaftaran d
       JOIN peserta s ON s.peserta_id = d.peserta_id
       LEFT JOIN evaluasi_praktik e ON e.pendaftaran_id = d.pendaftaran_id
       LEFT JOIN pengguna g ON g.pengguna_id = e.disahkan_oleh
      WHERE d.kelas_id = ? AND d.status_pendaftaran = 'DISETUJUI'
      ORDER BY s.nama, d.pendaftaran_id`, [kelasId]);

  let pengesahan = null;
  const peserta = rows.map((r) => {
    const dasar = { sesiTercatat: Number(r.tercatat), hadir: Number(r.hadir), nilai: r.nilai_praktik };
    const sah = r.disahkan_oleh !== null;
    if (sah && !pengesahan) {
      pengesahan = { oleh: r.pengesah, pada: formatWaktu(keDate(r.disahkan_pada), cfg.zonaWaktu) };
    }
    const kode = sah ? r.status_kelulusan : aturan.tentukanStatus(dasar);
    return {
      id: r.pendaftaran_id,
      evaluasiId: r.evaluasi_id,
      nama: r.nama,
      ...dasar,
      izin: Number(r.izin),
      kode,
      alasan: kode === 'BELUM_DAPAT_DIEVALUASI' ? aturan.alasanBelum(dasar) : '',
      sah,
    };
  });

  const ringkasan = { LULUS: 0, TIDAK_LULUS: 0, BELUM_DAPAT_DIEVALUASI: 0 };
  peserta.forEach((p) => { ringkasan[p.kode] += 1; });
  const mulai10 = k.sesi10_mulai ? keDate(k.sesi10_mulai) : null;
  const dinilai = STATUS_KELAS_DINILAI.includes(k.status_kelas);

  return {
    kelas: {
      id: k.kelas_id,
      nama: k.nama_kelas,
      status: k.status_kelas,
      instrukturId: k.instruktur_id,
      instruktur: k.instruktur,
      sesiAkhirMulai: Boolean(mulai10 && mulai10 <= sekarang),
      sesiAkhirJadwal: mulai10 ? formatSesi(mulai10, keDate(k.sesi10_selesai), cfg.zonaWaktu) : null,
    },
    peserta,
    ringkasan,
    pengesahan,
    // Tombol Sahkan aktif hanya bila semua peserta sudah dapat dievaluasi (REQ-D02 kriteria 3).
    bisaSahkan: dinilai && !pengesahan && peserta.length > 0 && ringkasan.BELUM_DAPAT_DIEVALUASI === 0,
    versi: versiRekap(peserta),
  };
}

/** Sidik jari data yang dilihat Pengurus inti; berubah bila presensi atau nilai berubah. */
function versiRekap(peserta) {
  const isi = JSON.stringify(peserta.map((p) => [p.id, p.sesiTercatat, p.hadir, p.nilai]));
  return crypto.createHash('sha256').update(isi).digest('hex').slice(0, 16);
}

/** Bentuk tampilan status untuk layar (label Bahasa Indonesia, bukan kode). */
const tampil = (kode) => { const s = label(kode); return { label: s.label, icon: s.icon, chip: s.chip }; };

/**
 * PUT /api/v1/evaluasi/{pendaftaran_id} · Instruktur kelas itu (REQ-F04).
 * Nilai diperiksa, disimpan, status dihitung ulang, dan setiap pengisian/perubahan dicatat di audit.
 * @param {{ pelaku: { id: number }, sekarang: Date }} konteks
 */
async function simpanNilai(pool, pendaftaranId, body, { pelaku, sekarang }) {
  if (!Number.isSafeInteger(pendaftaranId) || pendaftaranId <= 0) throw galat.tidakAda();
  const b = body && typeof body === 'object' ? body : {};
  const baca = aturan.bacaNilai(b.nilai_praktik);
  if (!baca.ok) throw new AppError(400, 'ERR_VALIDATION', baca.pesan, { field: 'nilai_praktik' });

  // kelas_id pendaftaran tidak pernah berubah; dibaca di luar transaksi (lihat services/seleksi.js).
  const cari = await pool.query('SELECT kelas_id FROM pendaftaran WHERE pendaftaran_id = ?', [pendaftaranId]);
  if (!cari.length) throw galat.tidakAda();
  const kelasId = cari[0].kelas_id;
  const waktu = keSql(sekarang);

  return transaksi(pool, async (conn) => {
    const [kelas] = await conn.query(
      'SELECT instruktur_id, status_kelas FROM kelas_pelatihan WHERE kelas_id = ? FOR UPDATE', [kelasId]);
    if (kelas.instruktur_id !== pelaku.id) throw galat.bukanInstruktur();
    if (!STATUS_KELAS_DINILAI.includes(kelas.status_kelas)) throw galat.kelasBelumJalan();
    const [s10] = await conn.query(
      'SELECT waktu_mulai, waktu_selesai FROM sesi_pelatihan WHERE kelas_id = ? AND nomor_sesi = ?', [kelasId, aturan.JUMLAH_SESI]);
    if (!s10 || keDate(s10.waktu_mulai) > sekarang) throw galat.sesiAkhirBelum(null);

    const [d] = await conn.query('SELECT status_pendaftaran FROM pendaftaran WHERE pendaftaran_id = ?', [pendaftaranId]);
    if (d.status_pendaftaran !== 'DISETUJUI') throw galat.bukanPeserta();

    const [e] = await conn.query(
      'SELECT evaluasi_id, nilai_praktik, disahkan_oleh FROM evaluasi_praktik WHERE pendaftaran_id = ? FOR UPDATE', [pendaftaranId]);
    if (e && e.disahkan_oleh !== null) throw galat.sudahSah();

    const [h] = await conn.query(
      `SELECT COUNT(*) AS tercatat, COALESCE(SUM(p.status_hadir = 'HADIR'), 0) AS hadir
         FROM presensi p JOIN sesi_pelatihan x ON x.sesi_id = p.sesi_id
        WHERE p.pendaftaran_id = ? AND x.kelas_id = ?`, [pendaftaranId, kelasId]);
    const kode = aturan.tentukanStatus({ sesiTercatat: Number(h.tercatat), hadir: Number(h.hadir), nilai: baca.nilai });
    const hasil = (berubah) => ({
      pendaftaran_id: pendaftaranId, nilai_praktik: baca.nilai, status_kelulusan: kode, tampil: tampil(kode), berubah,
    });

    if (e && e.nilai_praktik === baca.nilai) return hasil(false); // nilai sama: tidak ada perubahan, tidak diaudit

    let evaluasiId;
    if (e) {
      evaluasiId = e.evaluasi_id;
      await conn.query(
        `UPDATE evaluasi_praktik SET nilai_praktik = ?, instruktur_id = ?, dinilai_pada = ?, status_kelulusan = ?
          WHERE evaluasi_id = ?`, [baca.nilai, pelaku.id, waktu, kode, evaluasiId]);
    } else {
      const r = await conn.query(
        `INSERT INTO evaluasi_praktik (pendaftaran_id, instruktur_id, nilai_praktik, dinilai_pada, status_kelulusan)
         VALUES (?, ?, ?, ?, ?)`, [pendaftaranId, pelaku.id, baca.nilai, waktu, kode]);
      evaluasiId = r.insertId;
    }
    const sebelum = e ? e.nilai_praktik : null;
    await audit(conn, { penggunaId: pelaku.id, entitas: 'EVALUASI', id: evaluasiId,
      aksi: sebelum === null ? 'ISI_NILAI' : 'UBAH_NILAI', sebelum, sesudah: baca.nilai, waktu });
    return hasil(true);
  });
}

/**
 * POST /api/v1/kelas/{kelas_id}/pengesahan · Pengurus inti (REQ-D02 P-3.4, REQ-D05).
 * Mengesahkan hasil semua peserta satu kelas sekaligus. Ditolak bila ada data belum lengkap, sudah sah,
 * atau data berubah sejak halaman dibuka (versi_rekap). Setiap peserta mendapat satu baris audit SAHKAN.
 * @param {{ pelaku: { id: number }, sekarang: Date, cfg: object }} konteks
 */
async function sahkan(pool, kelasId, body, { pelaku, sekarang, cfg }) {
  if (!Number.isSafeInteger(kelasId) || kelasId <= 0) throw galat.kelasTidakAda();
  const b = body && typeof body === 'object' ? body : {};
  if (typeof b.versi_rekap !== 'string' || !/^[0-9a-f]{16}$/.test(b.versi_rekap)) {
    throw new AppError(400, 'ERR_VALIDATION', 'Versi rekap tidak valid. Muat ulang halaman.', { field: 'versi_rekap' });
  }
  const waktu = keSql(sekarang);

  return transaksi(pool, async (conn) => {
    const [kunci] = await conn.query('SELECT kelas_id FROM kelas_pelatihan WHERE kelas_id = ? FOR UPDATE', [kelasId]);
    if (!kunci) throw galat.kelasTidakAda();
    const r = await rekap(conn, kelasId, { cfg, sekarang });
    if (!STATUS_KELAS_DINILAI.includes(r.kelas.status)) throw galat.kelasBelumJalan();
    if (r.pengesahan) throw galat.sudahSahKelas();
    if (!r.peserta.length) throw galat.tanpaPeserta();
    if (r.ringkasan.BELUM_DAPAT_DIEVALUASI > 0) throw galat.belumLengkap();
    if (r.versi !== b.versi_rekap) throw galat.berubah();

    for (const p of r.peserta) {
      await conn.query(
        `UPDATE evaluasi_praktik SET status_kelulusan = ?, disahkan_oleh = ?, disahkan_pada = ?
          WHERE evaluasi_id = ? AND disahkan_oleh IS NULL`, [p.kode, pelaku.id, waktu, p.evaluasiId]);
      await audit(conn, { penggunaId: pelaku.id, entitas: 'EVALUASI', id: p.evaluasiId, aksi: 'SAHKAN',
        sebelum: 'BELUM_SAH', sesudah: p.kode, alasan: `Dasar: HADIR ${p.hadir} dari ${aturan.JUMLAH_SESI} sesi, nilai ${p.nilai}`, waktu });
    }
    // REQ-D06: surat terbit untuk yang LULUS di transaksi yang sama (nomor urut + audit TERBITKAN_SURAT).
    const suratIds = await surat.terbitkanKelas(conn, kelasId, { sekarang, cfg });
    return {
      kelas_id: kelasId,
      disahkan: r.peserta.length,
      lulus: r.ringkasan.LULUS,
      tidak_lulus: r.ringkasan.TIDAK_LULUS,
      surat_terbit: suratIds.length,
      surat_ids: suratIds,
      disahkan_pada: new Date(Math.floor(sekarang.getTime() / 1000) * 1000).toISOString(),
    };
  });
}

module.exports = { daftarKelas, rekap, simpanNilai, sahkan, tampil, STATUS_KELAS_DINILAI };
