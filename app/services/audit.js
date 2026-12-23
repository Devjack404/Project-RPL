// Jejak audit untuk Pengurus inti (REQ-D05, T24; matriks akses G1 5.3: hanya Pengurus inti yang melihat).
// Hanya membaca AUDIT_LOG (akun aplikasi memang hanya punya SELECT + INSERT di tabel itu).
// Baris audit tidak memuat NIK utuh (CHECK di skema); halaman ini juga tidak membuka data pribadi lain
// selain nama peserta, kode peserta, dan nama kelas yang memang sudah dilihat Pengurus di halaman lain.
const { keSql, keDate } = require('../db/pool');
const { formatWaktu } = require('../lib/waktu');
const { status } = require('../lib/labels');
const { NAMA_PERAN } = require('../middleware/peran');

const PER_HALAMAN = 50;

// Kelompok filter di layar → entitas di AUDIT_LOG. Nama entitas dan aksi mengikuti catat() di G2 Gambar 6.5–6.7.
// Baris sebelum 22 Des 2026 memakai nama lama (EVALUASI, SURAT, KOREKSI_PRESENSI). Audit tidak boleh diubah
// (REQ-D05), jadi nama lama tetap dikenali di sini, hanya untuk dibaca.
const JENIS = {
  pendaftaran: { label: 'Pendaftaran & seleksi', icon: 'fact_check', entitas: ['PENDAFTARAN'] },
  kelas: { label: 'Kelas', icon: 'school', entitas: ['KELAS'] },
  presensi: { label: 'Presensi', icon: 'how_to_reg', entitas: ['PRESENSI'] },
  nilai: { label: 'Nilai & pengesahan', icon: 'grading', entitas: ['EVALUASI_PRAKTIK', 'EVALUASI'] },
  surat: { label: 'Surat', icon: 'description', entitas: ['SURAT_HASIL', 'SURAT'] },
  pin: { label: 'PIN peserta', icon: 'lock_reset', entitas: ['PESERTA'] },
};

// Kode aksi → kalimat untuk layar (kode mentah tidak tampil ke pengguna, REQ-N03).
const AKSI = {
  DAFTAR: { label: 'Mendaftar sendiri', icon: 'person_add' },
  DAFTAR_DIBANTU: { label: 'Mendaftarkan peserta', icon: 'person_add' },
  SETUJUI: { label: 'Menyetujui pendaftaran', icon: 'check_circle' },
  TOLAK: { label: 'Menolak pendaftaran', icon: 'cancel' },
  TOLAK_OTOMATIS: { label: 'Menolak otomatis', icon: 'block' },
  LIHAT_NIK: { label: 'Membuka NIK utuh', icon: 'visibility' },
  UNDURKAN_DIRI: { label: 'Mengundurkan diri', icon: 'logout' },
  KUOTA_PENUH: { label: 'Menutup kelas karena kuota penuh', icon: 'groups' },
  KOREKSI: { label: 'Mengoreksi presensi', icon: 'edit' },
  KOREKSI_PRESENSI: { label: 'Mengoreksi presensi', icon: 'edit' }, // nama lama
  ISI_NILAI: { label: 'Mengisi nilai praktik', icon: 'edit_note' },
  UBAH_NILAI: { label: 'Mengubah nilai praktik', icon: 'edit' },
  SAHKAN: { label: 'Mengesahkan hasil', icon: 'verified' },
  TERBITKAN_SURAT: { label: 'Menerbitkan surat', icon: 'description' },
  BATALKAN_SURAT: { label: 'Membatalkan surat', icon: 'block' },
  GANTI_PIN: { label: 'Mengganti PIN peserta', icon: 'lock_reset' },
  // Kelola kelas dan jadwal (REQ-F11)
  BUAT_KELAS: { label: 'Membuat kelas', icon: 'add_circle' },
  UBAH_KELAS: { label: 'Mengubah data kelas', icon: 'edit' },
  ATUR_SESI: { label: 'Mengatur jadwal sesi', icon: 'edit_calendar' },
  HAPUS_SESI: { label: 'Menghapus sesi', icon: 'event_busy' },
  BUKA_KELAS: { label: 'Membuka pendaftaran kelas', icon: 'how_to_reg' },
  MULAI_KELAS: { label: 'Memulai kelas', icon: 'play_circle' },
  SELESAIKAN_KELAS: { label: 'Menyelesaikan kelas', icon: 'done_all' },
};

const aksiLabel = (kode) => AKSI[kode] || { label: kode, icon: 'history' };

const TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

/** Awal hari 'YYYY-MM-DD' di zona desa, sebagai Date UTC. */
function awalHari(teks, zona) {
  const [y, m, d] = teks.split('-').map(Number);
  const tebak = Date.UTC(y, m - 1, d);
  const bagian = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: zona, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(tebak)).map((p) => [p.type, p.value]));
  const terlihat = Date.UTC(+bagian.year, +bagian.month - 1, +bagian.day, +bagian.hour, +bagian.minute, +bagian.second);
  return new Date(tebak - (terlihat - tebak));
}

/** Baca filter dari query string; isian yang salah diabaikan (dianggap kosong), bukan galat. */
function bacaFilter(q = {}) {
  const jenis = typeof q.jenis === 'string' && Object.hasOwn(JENIS, q.jenis) ? q.jenis : '';
  const tgl = (v) => {
    if (typeof v !== 'string' || !TANGGAL.test(v)) return '';
    const d = new Date(`${v}T00:00:00Z`);
    return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? '' : v;
  };
  let dari = tgl(q.dari);
  let sampai = tgl(q.sampai);
  if (dari && sampai && dari > sampai) [dari, sampai] = [sampai, dari];
  const sebelum = typeof q.sebelum === 'string' && /^\d{1,18}$/.test(q.sebelum) ? q.sebelum : '';
  return { jenis, dari, sampai, sebelum };
}

/** Nilai lama/baru untuk layar: kode status → label; angka nilai → koma desimal. */
function tampilNilai(v) {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v);
  if (/^[A-Z_]+$/.test(s)) return status(s).label;
  if (/^\d+(\.\d+)?$/.test(s)) return s.replace('.', ',');
  return s;
}

// Rincian data yang diubah, dicari sekaligus per entitas (satu query per jenis, bukan per baris).
const RINCIAN = {
  PENDAFTARAN: `SELECT d.pendaftaran_id AS id, p.nama, p.kode_peserta, k.nama_kelas, NULL AS tambahan
                  FROM pendaftaran d JOIN peserta p ON p.peserta_id = d.peserta_id JOIN kelas_pelatihan k ON k.kelas_id = d.kelas_id
                 WHERE d.pendaftaran_id IN (?)`,
  PRESENSI: `SELECT r.presensi_id AS id, p.nama, p.kode_peserta, k.nama_kelas, CONCAT('Sesi ', s.nomor_sesi) AS tambahan
               FROM presensi r JOIN pendaftaran d ON d.pendaftaran_id = r.pendaftaran_id
               JOIN peserta p ON p.peserta_id = d.peserta_id JOIN kelas_pelatihan k ON k.kelas_id = d.kelas_id
               JOIN sesi_pelatihan s ON s.sesi_id = r.sesi_id
              WHERE r.presensi_id IN (?)`,
  EVALUASI_PRAKTIK: `SELECT e.evaluasi_id AS id, p.nama, p.kode_peserta, k.nama_kelas, NULL AS tambahan
               FROM evaluasi_praktik e JOIN pendaftaran d ON d.pendaftaran_id = e.pendaftaran_id
               JOIN peserta p ON p.peserta_id = d.peserta_id JOIN kelas_pelatihan k ON k.kelas_id = d.kelas_id
              WHERE e.evaluasi_id IN (?)`,
  SURAT_HASIL: `SELECT h.surat_id AS id, p.nama, p.kode_peserta, k.nama_kelas, h.nomor_registrasi AS tambahan
            FROM surat_hasil h JOIN pendaftaran d ON d.pendaftaran_id = h.pendaftaran_id
            JOIN peserta p ON p.peserta_id = d.peserta_id JOIN kelas_pelatihan k ON k.kelas_id = d.kelas_id
           WHERE h.surat_id IN (?)`,
  KELAS: `SELECT kelas_id AS id, NULL AS nama, NULL AS kode_peserta, nama_kelas, NULL AS tambahan
            FROM kelas_pelatihan WHERE kelas_id IN (?)`,
  PESERTA: `SELECT peserta_id AS id, nama, kode_peserta, NULL AS nama_kelas, NULL AS tambahan
              FROM peserta WHERE peserta_id IN (?)`,
};

// Nama entitas lama menunjuk data yang sama.
RINCIAN.EVALUASI = RINCIAN.EVALUASI_PRAKTIK;
RINCIAN.SURAT = RINCIAN.SURAT_HASIL;

async function muatRincian(pool, baris) {
  const perEntitas = new Map();
  for (const b of baris) {
    if (!RINCIAN[b.entitas]) continue;
    if (!perEntitas.has(b.entitas)) perEntitas.set(b.entitas, new Set());
    perEntitas.get(b.entitas).add(String(b.entitas_id));
  }
  const hasil = new Map();
  for (const [entitas, ids] of perEntitas) {
    const rows = await pool.query(RINCIAN[entitas], [[...ids]]);
    for (const r of rows) hasil.set(`${entitas}:${r.id}`, r);
  }
  return hasil;
}

/**
 * Satu halaman jejak audit, terbaru dulu. Halaman berikutnya memakai `sebelum` = audit_id terakhir
 * (keyset, tetap cepat walau tabel terus bertambah).
 * @returns {{ filter, total, baris: object[], berikutnya: string|null, JENIS }}
 */
async function daftar(pool, query, { cfg }) {
  const filter = bacaFilter(query);
  const zona = cfg.zonaWaktu;
  const syarat = [];
  const param = [];
  if (filter.jenis) { syarat.push('a.entitas IN (?)'); param.push(JENIS[filter.jenis].entitas); }
  if (filter.dari) { syarat.push('a.waktu_aksi >= ?'); param.push(keSql(awalHari(filter.dari, zona))); }
  if (filter.sampai) {
    const besok = new Date(Date.parse(`${filter.sampai}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
    syarat.push('a.waktu_aksi < ?'); param.push(keSql(awalHari(besok, zona)));
  }
  const where = syarat.length ? `WHERE ${syarat.join(' AND ')}` : '';
  const [{ n }] = await pool.query(`SELECT COUNT(*) AS n FROM audit_log a ${where}`, param);

  const halaman = [...syarat];
  const paramHalaman = [...param];
  if (filter.sebelum) { halaman.push('a.audit_id < ?'); paramHalaman.push(filter.sebelum); }
  const rows = await pool.query(
    `SELECT a.audit_id, a.aktor, a.entitas, a.entitas_id, a.aksi, a.nilai_sebelum, a.nilai_sesudah, a.alasan, a.waktu_aksi,
            g.nama AS staf_nama, g.peran AS staf_peran
       FROM audit_log a LEFT JOIN pengguna g ON g.pengguna_id = a.pengguna_id
       ${halaman.length ? `WHERE ${halaman.join(' AND ')}` : ''}
      ORDER BY a.audit_id DESC
      LIMIT ${PER_HALAMAN + 1}`, paramHalaman);
  const adaLagi = rows.length > PER_HALAMAN;
  const isi = rows.slice(0, PER_HALAMAN);
  const rinci = await muatRincian(pool, isi);

  const baris = isi.map((a) => {
    const r = rinci.get(`${a.entitas}:${a.entitas_id}`) || null;
    const pelaku = a.aktor === 'STAF'
      ? { nama: a.staf_nama || 'Staf', peran: NAMA_PERAN[a.staf_peran] || 'Staf', icon: 'badge' }
      : a.aktor === 'PESERTA'
        ? { nama: r && r.nama ? r.nama : 'Pemuda', peran: 'Pemuda', icon: 'person' }
        : { nama: 'Sistem', peran: 'Otomatis', icon: 'smart_toy' };
    const sasaran = r
      ? [r.nama, r.nama_kelas, r.tambahan].filter(Boolean).join(' · ')
      : `Data #${a.entitas_id}`;
    return {
      id: String(a.audit_id),
      waktu: formatWaktu(keDate(a.waktu_aksi), zona),
      aksi: aksiLabel(a.aksi),
      pelaku,
      sasaran,
      kodePeserta: r ? r.kode_peserta : null,
      sebelum: tampilNilai(a.nilai_sebelum),
      sesudah: tampilNilai(a.nilai_sesudah),
      alasan: a.alasan,
    };
  });

  return {
    filter,
    total: Number(n),
    baris,
    berikutnya: adaLagi ? baris[baris.length - 1].id : null,
    JENIS,
  };
}

module.exports = { daftar, bacaFilter, tampilNilai, awalHari, AKSI, JENIS, PER_HALAMAN };
