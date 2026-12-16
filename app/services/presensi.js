// P-2 Catat Presensi (REQ-F03, REQ-N01, REQ-N02, REQ-D05).
// HP mengirim satu paket per sesi (G1 5.5 API 3). sync_key yang sudah ada dilewati; pasangan
// pendaftaran–sesi yang sudah ada dengan kunci lain adalah koreksi dan dicatat di audit beserta alasan.
// Data ke HP hanya nama peserta (tanpa NIK).
const { AppError } = require('../lib/galat');
const { formatSesi, formatTanggalPendek, formatWaktu } = require('../lib/waktu');
const { transaksi, keSql, keDate } = require('../db/pool');

const STATUS = ['HADIR', 'IZIN', 'ALFA'];
const MAKS_ITEM = 100;

const galatPaket = (pesan) => new AppError(400, 'ERR_INVALID_BATCH_PAYLOAD', pesan);

// Kode alasan item ditolak (dilaporkan kembali ke HP, bukan galat seluruh paket).
const TOLAK = {
  ISIAN_TIDAK_VALID: 'Data presensi tidak lengkap atau tidak valid.',
  STATUS_TIDAK_VALID: 'Status harus Hadir, Izin, atau Alfa.',
  BUKAN_PESERTA_KELAS: 'Peserta ini tidak terdaftar sebagai peserta diterima di kelas ini.',
  KUNCI_BENTROK: 'Kode sinkron sudah dipakai untuk peserta atau sesi lain.',
  ALASAN_KOREKSI_WAJIB: 'Presensi ini sudah tersimpan di server. Mengubahnya wajib disertai alasan koreksi.',
  // G2 6.7 no. 7: presensi ditolak bila evaluasi peserta sudah disahkan.
  PRESENSI_TERKUNCI: 'Hasil peserta ini sudah disahkan Pengurus inti. Presensinya terkunci dan tidak bisa diubah lagi.',
};

/**
 * Peserta kelas ini yang hasilnya sudah disahkan (REQ-D02 P-3.4, per pendaftaran sesuai G2 Gambar 6.7):
 * Map pendaftaran_id → { pada, oleh }. Presensi peserta ini terkunci (G2 6.7 no. 7).
 * @param db pool atau koneksi transaksi
 */
async function pesertaDisahkan(db, kelasId) {
  const rows = await db.query(
    `SELECT e.pendaftaran_id, e.disahkan_pada, u.nama FROM evaluasi_praktik e
       JOIN pendaftaran d ON d.pendaftaran_id = e.pendaftaran_id
       JOIN pengguna u ON u.pengguna_id = e.disahkan_oleh
      WHERE d.kelas_id = ? AND e.disahkan_oleh IS NOT NULL
      ORDER BY e.disahkan_pada`, [kelasId]);
  return new Map(rows.map((r) => [r.pendaftaran_id, { pada: keDate(r.disahkan_pada), oleh: r.nama }]));
}

const angkaPositif = (v) => Number.isSafeInteger(v) && v > 0;

/** Kelas BERJALAN yang diampu Instruktur ini (REQ-F03 prasyarat). */
async function kelasDiampu(pool, instrukturId) {
  const rows = await pool.query(
    `SELECT kelas_id, nama_kelas FROM kelas_pelatihan
      WHERE instruktur_id = ? AND status_kelas = 'BERJALAN' ORDER BY tanggal_mulai, kelas_id`, [instrukturId]);
  return rows.map((k) => ({ id: k.kelas_id, nama: k.nama_kelas }));
}

/**
 * Data halaman presensi satu sesi: jadwal 10 sesi, peserta DISETUJUI (nama saja), status yang
 * sudah tersimpan di server, dan jumlah HADIR di sesi-sesi sebelumnya.
 */
async function dataSesi(pool, { kelasId, nomorSesi, cfg, sekarang }) {
  const sesiRows = await pool.query(
    `SELECT sesi_id, nomor_sesi, waktu_mulai, waktu_selesai, durasi_jp FROM sesi_pelatihan
      WHERE kelas_id = ? ORDER BY nomor_sesi`, [kelasId]);
  const sesi = sesiRows.map((s) => {
    const mulai = keDate(s.waktu_mulai);
    return {
      id: s.sesi_id,
      nomor: s.nomor_sesi,
      jp: s.durasi_jp,
      dimulai: mulai <= sekarang,
      tanggal: formatTanggalPendek(mulai, cfg.zonaWaktu),
      jadwal: formatSesi(mulai, keDate(s.waktu_selesai), cfg.zonaWaktu),
    };
  });
  const sah = await pesertaDisahkan(pool, kelasId);
  if (!sesi.length) return { sesi, aktif: null, peserta: [], terkunci: null };
  const sudah = sesi.filter((s) => s.dimulai);
  const aktif = sesi.find((s) => s.nomor === nomorSesi && s.dimulai) || sudah[sudah.length - 1] || sesi[0];

  const peserta = await pool.query(
    `SELECT d.pendaftaran_id, s.nama,
            (SELECT p.status_hadir FROM presensi p WHERE p.pendaftaran_id = d.pendaftaran_id AND p.sesi_id = ?) AS status_server,
            (SELECT COUNT(*) FROM presensi p JOIN sesi_pelatihan x ON x.sesi_id = p.sesi_id
              WHERE p.pendaftaran_id = d.pendaftaran_id AND x.nomor_sesi < ? AND p.status_hadir = 'HADIR') AS hadir_sebelumnya
       FROM pendaftaran d JOIN peserta s ON s.peserta_id = d.peserta_id
      WHERE d.kelas_id = ? AND d.status_pendaftaran = 'DISETUJUI'
      ORDER BY s.nama, d.pendaftaran_id`, [aktif.id, aktif.nomor, kelasId]);
  // Semua peserta sudah disahkan → seluruh halaman terkunci (banner berisi pengesahan terakhir).
  const terakhir = [...sah.values()].at(-1);
  const terkunci = peserta.length && peserta.every((p) => sah.has(p.pendaftaran_id))
    ? { oleh: terakhir.oleh, pada: formatWaktu(terakhir.pada, cfg.zonaWaktu) } : null;
  return {
    sesi,
    aktif,
    terkunci,
    jumlahTerkunci: peserta.filter((p) => sah.has(p.pendaftaran_id)).length,
    peserta: peserta.map((p) => ({
      id: p.pendaftaran_id, nama: p.nama, status: p.status_server || null, hadirSebelumnya: Number(p.hadir_sebelumnya),
      terkunci: sah.has(p.pendaftaran_id),
    })),
  };
}

/** Periksa bentuk paket. Item yang salah tidak menggagalkan paket; dilaporkan di `ditolak`. */
function bacaPaket(body) {
  const b = body && typeof body === 'object' ? body : {};
  const kelasId = b.kelas_id;
  const sesiId = b.sesi_id;
  if (!angkaPositif(kelasId) || !angkaPositif(sesiId)) throw galatPaket('kelas_id dan sesi_id wajib berupa angka.');
  if (!Array.isArray(b.presensi_items) || !b.presensi_items.length) throw galatPaket('presensi_items wajib berisi minimal satu presensi.');
  if (b.presensi_items.length > MAKS_ITEM) throw galatPaket(`Satu paket paling banyak ${MAKS_ITEM} presensi.`);
  return { kelasId, sesiId, items: b.presensi_items };
}

function periksaItem(it) {
  const x = it && typeof it === 'object' ? it : {};
  const syncKey = typeof x.sync_key === 'string' ? x.sync_key : '';
  const dicatat = typeof x.dicatat_pada === 'string' ? new Date(x.dicatat_pada) : null;
  if (!angkaPositif(x.pendaftaran_id) || !/^[A-Za-z0-9-]{8,100}$/.test(syncKey) || !dicatat || Number.isNaN(dicatat.getTime())) {
    return { kode: 'ISIAN_TIDAK_VALID' };
  }
  if (!STATUS.includes(x.status_hadir)) return { kode: 'STATUS_TIDAK_VALID' };
  let alasan = typeof x.alasan_koreksi === 'string' ? x.alasan_koreksi.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  alasan = alasan.slice(0, 255);
  // Alasan masuk audit: jangan sampai memuat NIK (CHECK ck_audit_tanpa_nik).
  if (/\d{16}/.test(alasan.replace(/[\s.-]/g, ''))) return { kode: 'ISIAN_TIDAK_VALID' };
  return { pendaftaranId: x.pendaftaran_id, status: x.status_hadir, syncKey, dicatat, alasan };
}

/**
 * POST /api/v1/presensi/batch-sync. Aman dikirim berulang (idempoten per sync_key).
 * @param {{ pelaku: { id: number }, sekarang: Date }} konteks
 */
async function sinkron(pool, body, { pelaku, sekarang }) {
  const { kelasId, sesiId, items } = bacaPaket(body);

  const jalankan = () => transaksi(pool, async (conn) => {
    // Kunci eksklusif baris kelas: paket presensi satu kelas diproses bergiliran, jadi paket kembar
    // yang tiba bersamaan (Sinkronkan + sinyal kembali) tidak saling menunggu kunci dan tidak buntu.
    const [kelas] = await conn.query(
      'SELECT kelas_id, instruktur_id, status_kelas FROM kelas_pelatihan WHERE kelas_id = ? FOR UPDATE', [kelasId]);
    if (!kelas) throw galatPaket('Kelas tidak ditemukan.');
    if (kelas.instruktur_id !== pelaku.id) {
      throw new AppError(403, 'ERR_NOT_CLASS_INSTRUCTOR', 'Anda bukan Instruktur kelas ini.');
    }
    const [sesi] = await conn.query('SELECT sesi_id, waktu_mulai FROM sesi_pelatihan WHERE sesi_id = ? AND kelas_id = ?', [sesiId, kelasId]);
    if (!sesi) throw galatPaket('Sesi tidak ditemukan di kelas ini.');
    if (kelas.status_kelas !== 'BERJALAN') {
      throw new AppError(409, 'ERR_CLASS_NOT_RUNNING', 'Presensi hanya bisa dicatat saat kelas sedang berjalan.');
    }
    if (keDate(sesi.waktu_mulai) > sekarang) {
      throw new AppError(409, 'ERR_SESSION_NOT_STARTED', 'Sesi ini belum dimulai, jadi presensinya belum bisa dicatat.');
    }

    const hasil = { total_diterima: items.length, berhasil_disimpan: 0, koreksi: 0, duplikat_dilewati: 0, ditolak: [] };
    const tolak = (it, kode) => hasil.ditolak.push({
      sync_key: it && typeof it.sync_key === 'string' ? it.sync_key.slice(0, 100) : null,
      pendaftaran_id: it && angkaPositif(it.pendaftaran_id) ? it.pendaftaran_id : null,
      kode, pesan: TOLAK[kode],
    });

    // Presensi peserta yang hasilnya sudah disahkan terkunci (G2 6.7 no. 7). Ditolak per item (bukan 409 seluruh
    // paket) agar HP Instruktur menerima jawaban sukses, membuang item yang tidak mungkin diterima, dan tidak mengirim ulang.
    const sah = await pesertaDisahkan(conn, kelasId);
    if (sah.size) hasil.presensi_terkunci = true;

    const pesertaSah = new Set((await conn.query(
      "SELECT pendaftaran_id FROM pendaftaran WHERE kelas_id = ? AND status_pendaftaran = 'DISETUJUI'", [kelasId],
    )).map((r) => r.pendaftaran_id));
    const waktuServer = keSql(sekarang);

    for (const mentah of items) {
      const it = periksaItem(mentah);
      if (it.kode) { tolak(mentah, it.kode); continue; }
      if (!pesertaSah.has(it.pendaftaranId)) { tolak(mentah, 'BUKAN_PESERTA_KELAS'); continue; }

      const [kunci] = await conn.query('SELECT pendaftaran_id, sesi_id FROM presensi WHERE sync_key = ?', [it.syncKey]);
      if (kunci) {
        if (kunci.pendaftaran_id === it.pendaftaranId && kunci.sesi_id === sesiId) hasil.duplikat_dilewati += 1;
        else tolak(mentah, 'KUNCI_BENTROK');
        continue;
      }

      const [ada] = await conn.query(
        'SELECT presensi_id, status_hadir FROM presensi WHERE pendaftaran_id = ? AND sesi_id = ? FOR UPDATE', [it.pendaftaranId, sesiId]);
      if (ada && ada.status_hadir === it.status) { hasil.duplikat_dilewati += 1; continue; } // isi sama, kunci lain: tidak ada perubahan
      if (sah.has(it.pendaftaranId)) { tolak(mentah, 'PRESENSI_TERKUNCI'); continue; }
      if (!ada) {
        await conn.query(
          `INSERT INTO presensi (pendaftaran_id, sesi_id, status_hadir, dicatat_oleh, dicatat_pada, sync_key)
           VALUES (?, ?, ?, ?, ?, ?)`, [it.pendaftaranId, sesiId, it.status, pelaku.id, keSql(it.dicatat), it.syncKey]);
        hasil.berhasil_disimpan += 1;
        continue;
      }
      if (!it.alasan) { tolak(mentah, 'ALASAN_KOREKSI_WAJIB'); continue; }

      // Koreksi setelah tersimpan di server (REQ-F03 kriteria 2, REQ-D05).
      await conn.query(
        `UPDATE presensi SET status_hadir = ?, dicatat_oleh = ?, dicatat_pada = ?, sync_key = ? WHERE presensi_id = ?`,
        [it.status, pelaku.id, keSql(it.dicatat), it.syncKey, ada.presensi_id]);
      await conn.query(
        `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
         VALUES ('STAF', ?, 'PRESENSI', ?, 'KOREKSI_PRESENSI', ?, ?, ?, ?)`,
        [pelaku.id, ada.presensi_id, ada.status_hadir, it.status, it.alasan, waktuServer]);
      hasil.berhasil_disimpan += 1;
      hasil.koreksi += 1;
    }
    return hasil;
  });

  try {
    return await jalankan();
  } catch (err) {
    // Paket yang sama terkirim dua kali bersamaan (tombol Sinkronkan + sinyal kembali): yang kalah
    // menabrak UNIQUE, lalu diulang sekali dan menemukan semua sync_key sebagai duplikat.
    if (err.code === 'ER_DUP_ENTRY' || err.errno === 1213) return jalankan();
    throw err;
  }
}

module.exports = { kelasDiampu, dataSesi, sinkron, pesertaDisahkan, STATUS, TOLAK };
