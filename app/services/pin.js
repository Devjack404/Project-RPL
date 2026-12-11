// Ganti PIN Pemuda yang lupa PIN (REQ-F06, keputusan sementara di luar G1, disetujui Deveror 11 Des 2026).
// G1 menulis "Selektor membuat PIN sementara". Diganti dengan: Pemuda datang ke Selektor, Selektor membuka profil
// peserta, lalu Pemuda sendiri mengetik PIN baru dua kali di perangkat Selektor. PIN itu langsung menjadi PIN tetap
// (Argon2id), jadi Selektor tidak pernah tahu PIN siapa pun. Kunci login dibuka oleh route (lib/batas-masuk.js),
// sesi Pemuda yang masih terbuka di perangkat lain diakhiri, dan audit mencatat Selektor + peserta tanpa PIN.
const { AppError } = require('../lib/galat');
const aturan = require('../lib/aturan');
const { hashRahasia, hashNik } = require('../lib/keamanan');
const { bacaKode } = require('./pemuda');
const { formatWaktu, formatTanggal } = require('../lib/waktu');
const { transaksi, keSql, keDate } = require('../db/pool');

const BATAS_HASIL = 20;
/** Isian berbentuk NIK 16 angka (boleh berspasi/bertitik/strip)? */
const adalahNik = (q) => typeof q === 'string' && /^\d{16}$/.test(q.replace(/[\s.-]/g, ''));
const tidakAda = () => new AppError(404, 'ERR_NOT_FOUND', 'Peserta tidak ditemukan.');

/**
 * Cari peserta untuk Selektor: kode peserta (DM-7K3Q9P / 7K3Q9P), NIK 16 angka dari KTP (dicocokkan lewat HMAC,
 * NIK tidak pernah disimpan atau ditampilkan utuh), atau bagian nama (minimal 3 huruf).
 * @returns {Promise<{ cara: 'kode'|'nik'|'nama'|null, hasil: object[], terpotong: boolean }>}
 */
async function cari(pool, q, { cfg }) {
  const teks = typeof q === 'string' ? q.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  if (!teks) return { cara: null, hasil: [], terpotong: false };

  let cara;
  let where;
  let param;
  const nik = teks.replace(/[\s.-]/g, '');
  const kode = bacaKode(teks);
  if (/^\d{16}$/.test(nik)) {
    cara = 'nik'; where = 's.nik_hash = ?'; param = [hashNik(nik, cfg.kunci.nikHmac)];
  } else if (kode) {
    cara = 'kode'; where = 's.kode_peserta = ?'; param = [kode];
  } else if (teks.replace(/[^\p{L}]/gu, '').length >= 3) {
    cara = 'nama'; where = 's.nama LIKE ?'; param = ['%' + teks.replace(/[\\%_]/g, '\\$&') + '%'];
  } else {
    return { cara: null, hasil: [], terpotong: false, pendek: true };
  }

  const rows = await pool.query(
    `SELECT s.peserta_id, s.nama, s.kode_peserta, s.dusun_rw, s.nik_samaran,
            (SELECT k.nama_kelas FROM pendaftaran d JOIN kelas_pelatihan k ON k.kelas_id = d.kelas_id
              WHERE d.peserta_id = s.peserta_id ORDER BY d.created_at DESC, d.pendaftaran_id DESC LIMIT 1) AS kelas_terakhir
       FROM peserta s WHERE ${where}
      ORDER BY s.nama, s.peserta_id LIMIT ${BATAS_HASIL + 1}`, param);
  return {
    cara,
    hasil: rows.slice(0, BATAS_HASIL).map((r) => ({
      id: r.peserta_id, nama: r.nama, kode_peserta: r.kode_peserta, dusun_rw: r.dusun_rw,
      nik_samaran: r.nik_samaran, kelas_terakhir: r.kelas_terakhir,
    })),
    terpotong: rows.length > BATAS_HASIL,
  };
}

/** Profil peserta untuk Selektor: data pencocokan dengan KTP (NIK samaran saja) + riwayat pendaftaran. */
async function profil(pool, pesertaId, { cfg }) {
  if (!Number.isSafeInteger(pesertaId) || pesertaId <= 0) return null;
  const [s] = await pool.query(
    `SELECT peserta_id, nama, kode_peserta, nik_samaran, jenis_kelamin, tanggal_lahir, dusun_rw, dibuat_pada
       FROM peserta WHERE peserta_id = ?`, [pesertaId]);
  if (!s) return null;
  const daftar = await pool.query(
    `SELECT d.pendaftaran_id, d.status_pendaftaran, d.created_at, k.nama_kelas
       FROM pendaftaran d JOIN kelas_pelatihan k ON k.kelas_id = d.kelas_id
      WHERE d.peserta_id = ? ORDER BY d.created_at DESC, d.pendaftaran_id DESC`, [pesertaId]);
  const [ganti] = await pool.query(
    `SELECT a.waktu_aksi, u.nama AS oleh FROM audit_log a LEFT JOIN pengguna u ON u.pengguna_id = a.pengguna_id
      WHERE a.entitas = 'PESERTA' AND a.entitas_id = ? AND a.aksi = 'GANTI_PIN'
      ORDER BY a.waktu_aksi DESC, a.audit_id DESC LIMIT 1`, [pesertaId]);
  return {
    id: s.peserta_id,
    nama: s.nama,
    kode_peserta: s.kode_peserta,
    nik_samaran: s.nik_samaran,
    jenis_kelamin: s.jenis_kelamin,
    tanggal_lahir: formatTanggal(s.tanggal_lahir),
    dusun_rw: s.dusun_rw,
    pendaftaran: daftar.map((d) => ({
      id: d.pendaftaran_id, kelas: d.nama_kelas, status: d.status_pendaftaran,
      pada: formatWaktu(keDate(d.created_at), cfg.zonaWaktu),
    })),
    pin_terakhir_diganti: ganti ? { pada: formatWaktu(keDate(ganti.waktu_aksi), cfg.zonaWaktu), oleh: ganti.oleh } : null,
  };
}

/** Periksa isian dua kolom. PIN tidak pernah ikut dalam pesan galat. */
function periksaPin(body) {
  const b = body && typeof body === 'object' ? body : {};
  const pin = typeof b.pin_baru === 'string' ? b.pin_baru.trim() : '';
  const ulangi = typeof b.ulangi_pin === 'string' ? b.ulangi_pin.trim() : '';
  if (!/^\d{6}$/.test(pin)) throw new AppError(400, 'ERR_VALIDATION', 'PIN baru harus 6 angka.', { field: 'pin_baru' });
  if (aturan.pinLemah(pin)) {
    throw new AppError(400, 'ERR_VALIDATION', 'PIN terlalu mudah ditebak. Hindari angka sama atau berurutan.', { field: 'pin_baru' });
  }
  if (ulangi !== pin) {
    throw new AppError(400, 'ERR_PIN_CONFIRMATION_MISMATCH', 'PIN yang diulang tidak sama. Ketik ulang keduanya.', { field: 'ulangi_pin' });
  }
  return pin;
}

/**
 * Simpan PIN baru yang diketik Pemuda sendiri. Satu transaksi: ganti hash, akhiri sesi Pemuda yang masih terbuka,
 * catat audit GANTI_PIN (aktor STAF = Selektor, entitas PESERTA = peserta; tanpa PIN).
 * @param {{ pelaku: { id: number }, sekarang: Date }} konteks
 * @returns {Promise<{ peserta_id: number, nama: string, kode_peserta: string, diganti_pada: string, sesi_diakhiri: number }>}
 */
async function gantiPin(pool, pesertaId, body, { pelaku, sekarang }) {
  if (!Number.isSafeInteger(pesertaId) || pesertaId <= 0) throw tidakAda();
  const pin = periksaPin(body);
  const [ada] = await pool.query('SELECT peserta_id FROM peserta WHERE peserta_id = ?', [pesertaId]);
  if (!ada) throw tidakAda();
  const hash = await hashRahasia(pin); // Argon2 sengaja lambat: di luar transaksi

  return transaksi(pool, async (conn) => {
    const [s] = await conn.query('SELECT peserta_id, nama, kode_peserta FROM peserta WHERE peserta_id = ? FOR UPDATE', [pesertaId]);
    if (!s) throw tidakAda();
    await conn.query('UPDATE peserta SET pin_hash = ? WHERE peserta_id = ?', [hash, pesertaId]);
    // Login lama dengan PIN lama (misalnya di HP yang dipinjam orang lain) ikut berakhir.
    const hapus = await conn.query(
      "DELETE FROM sesi_login WHERE JSON_VALUE(data, '$.pesertaId') = ?", [String(pesertaId)]);
    await conn.query(
      `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, alasan, waktu_aksi)
       VALUES ('STAF', ?, 'PESERTA', ?, 'GANTI_PIN', 'Lupa PIN; PIN baru diketik sendiri oleh peserta', ?)`,
      [pelaku.id, pesertaId, keSql(sekarang)]);
    return {
      peserta_id: s.peserta_id,
      nama: s.nama,
      kode_peserta: s.kode_peserta,
      diganti_pada: new Date(Math.floor(sekarang.getTime() / 1000) * 1000).toISOString(),
      sesi_diakhiri: Number(hapus.affectedRows || 0),
    };
  });
}

module.exports = { adalahNik, cari, profil, gantiPin, periksaPin };
