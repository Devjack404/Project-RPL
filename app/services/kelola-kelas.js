// Kelola kelas dan jadwal (REQ-F11, UC-04, P-5) · Pengurus inti.
// Mengikuti state machine KelasPelatihan di G2 (Gambar 6.9):
//   dibuat → DRAF; buka() [10 sesi lengkap, kuota 1–30] → DIBUKA;
//   mulai() [tanggal_mulai tiba] dari DIBUKA/KUOTA_PENUH → BERJALAN, pendaftar DIAJUKAN ditolak otomatis oleh SISTEM
//   (G2 6.7 no. 9); selesaikan() [sesi ke-10 sudah lewat dan presensi 10 sesi lengkap untuk semua peserta diterima] → SELESAI.
//   Syarat presensi lengkap mencegah kelas macet: presensi hanya diterima saat BERJALAN (P-2), sedangkan
//   pengesahan menolak data belum lengkap (G1 P-3.3/P-3.4, BELUM_DAPAT_DIEVALUASI). Kelas tidak bisa dibatalkan (batasan model G2).
// DIBUKA → KUOTA_PENUH tetap dikerjakan seleksi (P-1.2), tidak di sini.
// Semua perubahan ditulis ke AUDIT_LOG (entitas KELAS) dalam transaksi yang sama dengan perubahannya.
const { AppError } = require('../lib/galat');
const { uraiTanggal } = require('../lib/aturan');
const { status } = require('../lib/labels');
const { tanggalDiZona, formatTanggal, formatWaktu, jamDiZona, dariZona } = require('../lib/waktu');
const { transaksi, keSql, keDate } = require('../db/pool');

const JUMLAH_SESI = 10; // KD-07
const KUOTA_MAKS = 30; // KD-03; Permenaker 6/2025 Ps 14 (2) a: 1 instruktur : 30 peserta
const STATUS_BOLEH_UBAH = ['DRAF', 'DIBUKA', 'KUOTA_PENUH'];
const URUT_STATUS = ['DRAF', 'DIBUKA', 'KUOTA_PENUH', 'BERJALAN', 'SELESAI'];

/** Alasan tolak otomatis saat kelas dimulai (G2 6.7 no. 9). Tampil ke pendaftar di halaman status. */
const ALASAN_KELAS_MULAI = 'Pendaftaran ditutup karena kelas sudah dimulai';

// Nama kolom → label di layar dan di jejak audit.
const LABEL = {
  nama_kelas: 'Nama kelas',
  jenis_keterampilan: 'Jenis keterampilan',
  deskripsi: 'Deskripsi',
  tanggal_mulai: 'Tanggal mulai',
  tanggal_selesai: 'Tanggal selesai',
  kuota_maks: 'Kuota',
  instruktur_id: 'Instruktur',
};

const galat = {
  tidakAda: () => new AppError(404, 'ERR_NOT_FOUND', 'Kelas tidak ditemukan.'),
  terkunci: () => new AppError(409, 'ERR_CLASS_LOCKED',
    'Kelas yang sudah berjalan atau selesai tidak bisa diubah lagi.'),
  transisi: (dari, operasi) => new AppError(409, 'ERR_INVALID_TRANSITION',
    `Kelas berstatus "${status(dari).label}" tidak bisa ${operasi}.`),
};

// ---------- Pemeriksaan isian (tanpa basis data) ----------

const teks = (v) => (typeof v === 'string' ? v.normalize('NFC').replace(/\s+/g, ' ').trim() : '');
// AUDIT_LOG menolak 16 angka berurutan (pengaman NIK); teks kelas yang masuk audit diperiksa lebih dulu.
const adaNik = (s) => /\d{16}/.test(s.replace(/[\s.-]/g, ''));
const JAM = /^([01]\d|2[0-3]):[0-5]\d$/;

function bilanganBulat(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : NaN;
  if (typeof v === 'string' && /^\s*\d{1,6}\s*$/.test(v)) return Number(v);
  return NaN;
}

/**
 * Periksa isian kelas + sesi (REQ-F11). Semua galat dikumpulkan per kolom, lalu dilempar sekali
 * (400 ERR_VALIDATION, `fields` = { kolom: pesan }), agar formulir bisa menandai semuanya sekaligus.
 * @returns {{ kelas: object, sesi: object[] }}
 */
function bersihkan(body, { zona }) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const f = {};
  const kelas = {};

  kelas.nama_kelas = teks(b.nama_kelas);
  if (kelas.nama_kelas.length < 3) f.nama_kelas = 'Isi nama kelas (minimal 3 huruf).';
  else if (kelas.nama_kelas.length > 120) f.nama_kelas = 'Nama kelas paling banyak 120 karakter.';
  else if (adaNik(kelas.nama_kelas)) f.nama_kelas = 'Nama kelas tidak boleh memuat 16 angka berurutan.';

  kelas.jenis_keterampilan = teks(b.jenis_keterampilan);
  if (kelas.jenis_keterampilan.length < 2) f.jenis_keterampilan = 'Isi jenis keterampilan, contoh Tata boga.';
  else if (kelas.jenis_keterampilan.length > 100) f.jenis_keterampilan = 'Jenis keterampilan paling banyak 100 karakter.';
  else if (adaNik(kelas.jenis_keterampilan)) f.jenis_keterampilan = 'Jenis keterampilan tidak boleh memuat 16 angka berurutan.';

  kelas.deskripsi = teks(b.deskripsi) || null;
  if (kelas.deskripsi && kelas.deskripsi.length > 500) f.deskripsi = 'Deskripsi paling banyak 500 karakter.';
  else if (kelas.deskripsi && adaNik(kelas.deskripsi)) f.deskripsi = 'Deskripsi tidak boleh memuat 16 angka berurutan.';

  kelas.tanggal_mulai = typeof b.tanggal_mulai === 'string' ? b.tanggal_mulai : '';
  kelas.tanggal_selesai = typeof b.tanggal_selesai === 'string' ? b.tanggal_selesai : '';
  if (!uraiTanggal(kelas.tanggal_mulai)) f.tanggal_mulai = 'Pilih tanggal mulai.';
  if (!uraiTanggal(kelas.tanggal_selesai)) f.tanggal_selesai = 'Pilih tanggal selesai.';
  else if (!f.tanggal_mulai && kelas.tanggal_selesai < kelas.tanggal_mulai) {
    f.tanggal_selesai = 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
  }

  // REQ-F11 kriteria (2): kuota di atas 30 ditolak.
  kelas.kuota_maks = bilanganBulat(b.kuota_maks);
  if (Number.isNaN(kelas.kuota_maks) || kelas.kuota_maks < 1) f.kuota_maks = 'Kuota berupa angka 1 sampai 30.';
  else if (kelas.kuota_maks > KUOTA_MAKS) f.kuota_maks = 'Kuota paling banyak 30 peserta (1 instruktur untuk 30 peserta).';

  kelas.instruktur_id = bilanganBulat(b.instruktur_id);
  if (Number.isNaN(kelas.instruktur_id) || kelas.instruktur_id < 1) f.instruktur_id = 'Pilih Instruktur.';

  // Sesi: 0–10 baris; tiap baris yang dikirim harus lengkap. Nomor 1–10 tidak boleh dobel.
  const daftar = b.sesi === undefined ? [] : b.sesi;
  const sesi = [];
  if (!Array.isArray(daftar) || daftar.length > JUMLAH_SESI) {
    f.sesi = `Jadwal berisi paling banyak ${JUMLAH_SESI} sesi.`;
  } else {
    const dipakai = new Set();
    for (const s of daftar) {
      const x = s && typeof s === 'object' ? s : {};
      const nomor = bilanganBulat(x.nomor_sesi);
      if (Number.isNaN(nomor) || nomor < 1 || nomor > JUMLAH_SESI) { f.sesi = 'Nomor sesi harus 1 sampai 10.'; continue; }
      if (dipakai.has(nomor)) { f.sesi = `Sesi ${nomor} terisi dua kali.`; continue; }
      dipakai.add(nomor);
      const k = (kolom) => `sesi.${nomor}.${kolom}`;
      const tanggal = typeof x.tanggal === 'string' ? x.tanggal : '';
      const jamMulai = typeof x.jam_mulai === 'string' ? x.jam_mulai.slice(0, 5) : '';
      const jamSelesai = typeof x.jam_selesai === 'string' ? x.jam_selesai.slice(0, 5) : '';
      const jp = bilanganBulat(x.durasi_jp);
      const topik = teks(x.topik) || null;
      if (!uraiTanggal(tanggal)) f[k('tanggal')] = 'Pilih tanggal.';
      else if (!f.tanggal_mulai && !f.tanggal_selesai && (tanggal < kelas.tanggal_mulai || tanggal > kelas.tanggal_selesai)) {
        f[k('tanggal')] = 'Di luar tanggal mulai–selesai kelas.';
      }
      if (!JAM.test(jamMulai)) f[k('jam_mulai')] = 'Isi jam mulai.';
      if (!JAM.test(jamSelesai)) f[k('jam_selesai')] = 'Isi jam selesai.';
      else if (JAM.test(jamMulai) && jamSelesai <= jamMulai) f[k('jam_selesai')] = 'Harus setelah jam mulai.';
      if (Number.isNaN(jp) || jp < 1 || jp > 10) f[k('durasi_jp')] = 'JP 1–10.';
      if (topik && topik.length > 255) f[k('topik')] = 'Topik paling banyak 255 karakter.';
      else if (topik && adaNik(topik)) f[k('topik')] = 'Topik tidak boleh memuat 16 angka berurutan.';
      if ([k('tanggal'), k('jam_mulai'), k('jam_selesai'), k('durasi_jp'), k('topik')].some((n) => f[n])) continue;
      sesi.push({
        nomor, tanggal, jam_mulai: jamMulai, jam_selesai: jamSelesai, durasi_jp: jp, topik,
        mulai: dariZona(tanggal, jamMulai, zona), selesai: dariZona(tanggal, jamSelesai, zona),
      });
    }
    sesi.sort((a, b2) => a.nomor - b2.nomor);
    // Urutan waktu ikut nomor sesi: sesi berikutnya mulai setelah sesi sebelumnya selesai.
    for (let i = 1; i < sesi.length; i += 1) {
      if (sesi[i].mulai < sesi[i - 1].selesai) {
        f[`sesi.${sesi[i].nomor}.tanggal`] = `Harus setelah sesi ${sesi[i - 1].nomor} selesai.`;
      }
    }
  }

  const kunci = Object.keys(f);
  if (kunci.length) {
    throw new AppError(400, 'ERR_VALIDATION', 'Periksa lagi isian yang ditandai.', { field: kunci[0], fields: f });
  }
  return { kelas, sesi };
}

// ---------- Bantuan basis data ----------

const potong = (s, n = 100) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const tulisAudit = (conn, { aktor = 'STAF', penggunaId = null, entitas = 'KELAS', id, aksi, sebelum = null, sesudah = null, alasan = null, waktu }) =>
  conn.query(
    `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [aktor, penggunaId, entitas, id, aksi, sebelum === null ? null : potong(sebelum), sesudah === null ? null : potong(sesudah), alasan, waktu],
  );

/** REQ-F11 kriteria (3): Instruktur harus akun berperan INSTRUKTUR (dan masih aktif). */
async function pastikanInstruktur(conn, id) {
  const [u] = await conn.query('SELECT nama, peran, aktif FROM pengguna WHERE pengguna_id = ?', [id]);
  if (!u || u.peran !== 'INSTRUKTUR' || !u.aktif) {
    throw new AppError(400, 'ERR_VALIDATION', 'Instruktur harus akun berperan Instruktur yang masih aktif.', {
      field: 'instruktur_id', fields: { instruktur_id: 'Pilih akun berperan Instruktur yang masih aktif.' },
    });
  }
  return u.nama;
}

/** Ringkasan satu sesi untuk jejak audit: "Sesi 3: 12 Jan 2027, 08.00–11.00, 4 JP · Pola dasar". */
function ringkasSesi(s, zona) {
  const fmt = (d) => jamDiZona(d, zona).replace(':', '.');
  const tgl = formatTanggal(tanggalDiZona(s.mulai, zona));
  return `Sesi ${s.nomor}: ${tgl}, ${fmt(s.mulai)}–${fmt(s.selesai)}, ${s.durasi_jp} JP${s.topik ? ` · ${s.topik}` : ''}`;
}

const nilaiTampil = (kolom, v, namaInstruktur) => {
  if (v === null || v === undefined || v === '') return `${LABEL[kolom]}: kosong`;
  if (kolom === 'instruktur_id') return `${LABEL[kolom]}: ${namaInstruktur}`;
  if (kolom === 'tanggal_mulai' || kolom === 'tanggal_selesai') return `${LABEL[kolom]}: ${formatTanggal(v)}`;
  return `${LABEL[kolom]}: ${v}`;
};

async function sesiTersimpan(db, kelasId) {
  return (await db.query(
    `SELECT sesi_id, nomor_sesi, waktu_mulai, waktu_selesai, durasi_jp, keterangan FROM sesi_pelatihan
      WHERE kelas_id = ? ORDER BY nomor_sesi`, [kelasId])).map((s) => ({
    id: s.sesi_id, nomor: s.nomor_sesi, mulai: keDate(s.waktu_mulai), selesai: keDate(s.waktu_selesai),
    durasi_jp: s.durasi_jp, topik: s.keterangan || null,
  }));
}

const sesiSama = (a, b) => a.mulai.getTime() === b.mulai.getTime() && a.selesai.getTime() === b.selesai.getTime()
  && a.durasi_jp === b.durasi_jp && (a.topik || null) === (b.topik || null);

// ---------- Operasi ----------

/** Buat kelas baru berstatus DRAF beserta sesi yang sudah diisi (boleh belum 10). */
async function buat(pool, body, { pelaku, sekarang, cfg }) {
  const { kelas, sesi } = bersihkan(body, { zona: cfg.zonaWaktu });
  const waktu = keSql(sekarang);
  return transaksi(pool, async (conn) => {
    await pastikanInstruktur(conn, kelas.instruktur_id);
    const r = await conn.query(
      `INSERT INTO kelas_pelatihan (nama_kelas, jenis_keterampilan, deskripsi, tanggal_mulai, tanggal_selesai, kuota_maks,
         instruktur_id, status_kelas, dibuat_pada) VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAF', ?)`,
      [kelas.nama_kelas, kelas.jenis_keterampilan, kelas.deskripsi, kelas.tanggal_mulai, kelas.tanggal_selesai,
        kelas.kuota_maks, kelas.instruktur_id, waktu]);
    const id = r.insertId;
    await tulisAudit(conn, { penggunaId: pelaku.id, id, aksi: 'BUAT_KELAS', sesudah: 'DRAF', waktu });
    for (const s of sesi) {
      await conn.query(
        `INSERT INTO sesi_pelatihan (kelas_id, nomor_sesi, waktu_mulai, waktu_selesai, durasi_jp, keterangan)
         VALUES (?, ?, ?, ?, ?, ?)`, [id, s.nomor, keSql(s.mulai), keSql(s.selesai), s.durasi_jp, s.topik]);
      await tulisAudit(conn, { penggunaId: pelaku.id, id, aksi: 'ATUR_SESI', sesudah: ringkasSesi(s, cfg.zonaWaktu), waktu });
    }
    return { kelas_id: id, status_kelas: 'DRAF', jumlah_sesi: sesi.length };
  });
}

/**
 * Ubah data kelas dan jadwal (ganti seluruh isian). Boleh saat DRAF, DIBUKA, atau KUOTA_PENUH.
 * Setelah dibuka: kuota tetap (kuota dijaga PenjagaKuota saat seleksi) dan jadwal harus tetap 10 sesi.
 * Setiap kolom dan sesi yang berubah dicatat satu baris audit.
 */
async function ubah(pool, kelasId, body, { pelaku, sekarang, cfg }) {
  if (!Number.isSafeInteger(kelasId) || kelasId <= 0) throw galat.tidakAda();
  const zona = cfg.zonaWaktu;
  const { kelas: baru, sesi: sesiBaru } = bersihkan(body, { zona });
  const waktu = keSql(sekarang);
  return transaksi(pool, async (conn) => {
    const [lama] = await conn.query(
      `SELECT k.*, u.nama AS nama_instruktur FROM kelas_pelatihan k JOIN pengguna u ON u.pengguna_id = k.instruktur_id
        WHERE k.kelas_id = ? FOR UPDATE`, [kelasId]);
    if (!lama) throw galat.tidakAda();
    if (!STATUS_BOLEH_UBAH.includes(lama.status_kelas)) throw galat.terkunci();
    const sudahDibuka = lama.status_kelas !== 'DRAF';
    if (sudahDibuka && baru.kuota_maks !== lama.kuota_maks) {
      throw new AppError(409, 'ERR_CLASS_LOCKED', 'Kuota tidak bisa diubah setelah pendaftaran dibuka.', {
        field: 'kuota_maks', fields: { kuota_maks: 'Kuota terkunci sejak pendaftaran dibuka.' },
      });
    }
    if (sudahDibuka && sesiBaru.length !== JUMLAH_SESI) {
      throw new AppError(422, 'ERR_SESSIONS_INCOMPLETE', 'Kelas yang sudah dibuka harus tetap punya 10 sesi.', { field: 'sesi' });
    }
    const namaBaru = baru.instruktur_id === lama.instruktur_id ? lama.nama_instruktur : await pastikanInstruktur(conn, baru.instruktur_id);

    let perubahan = 0;
    const berubah = Object.keys(LABEL).filter((kolom) => (lama[kolom] ?? null) !== (baru[kolom] ?? null));
    if (berubah.length) {
      await conn.query(
        `UPDATE kelas_pelatihan SET nama_kelas = ?, jenis_keterampilan = ?, deskripsi = ?, tanggal_mulai = ?, tanggal_selesai = ?,
           kuota_maks = ?, instruktur_id = ? WHERE kelas_id = ?`,
        [baru.nama_kelas, baru.jenis_keterampilan, baru.deskripsi, baru.tanggal_mulai, baru.tanggal_selesai, baru.kuota_maks,
          baru.instruktur_id, kelasId]);
      for (const kolom of berubah) {
        await tulisAudit(conn, { penggunaId: pelaku.id, id: kelasId, aksi: 'UBAH_KELAS', waktu,
          sebelum: nilaiTampil(kolom, lama[kolom], lama.nama_instruktur), sesudah: nilaiTampil(kolom, baru[kolom], namaBaru) });
        perubahan += 1;
      }
    }

    const sesiLama = new Map((await sesiTersimpan(conn, kelasId)).map((s) => [s.nomor, s]));
    const nomorBaru = new Set(sesiBaru.map((s) => s.nomor));
    for (const s of sesiBaru) {
      const l = sesiLama.get(s.nomor);
      if (l && sesiSama(l, s)) continue;
      if (l) {
        await conn.query(
          'UPDATE sesi_pelatihan SET waktu_mulai = ?, waktu_selesai = ?, durasi_jp = ?, keterangan = ? WHERE sesi_id = ?',
          [keSql(s.mulai), keSql(s.selesai), s.durasi_jp, s.topik, l.id]);
      } else {
        await conn.query(
          `INSERT INTO sesi_pelatihan (kelas_id, nomor_sesi, waktu_mulai, waktu_selesai, durasi_jp, keterangan)
           VALUES (?, ?, ?, ?, ?, ?)`, [kelasId, s.nomor, keSql(s.mulai), keSql(s.selesai), s.durasi_jp, s.topik]);
      }
      await tulisAudit(conn, { penggunaId: pelaku.id, id: kelasId, aksi: 'ATUR_SESI', waktu,
        sebelum: l ? ringkasSesi(l, zona) : null, sesudah: ringkasSesi(s, zona) });
      perubahan += 1;
    }
    // Sesi yang dikosongkan hanya mungkin saat DRAF (belum ada presensi yang menempel).
    for (const [nomor, l] of sesiLama) {
      if (nomorBaru.has(nomor)) continue;
      await conn.query('DELETE FROM sesi_pelatihan WHERE sesi_id = ?', [l.id]);
      await tulisAudit(conn, { penggunaId: pelaku.id, id: kelasId, aksi: 'HAPUS_SESI', waktu, sebelum: ringkasSesi(l, zona) });
      perubahan += 1;
    }
    return { kelas_id: kelasId, status_kelas: lama.status_kelas, jumlah_sesi: sesiBaru.length, perubahan };
  });
}

/** Syarat tiap operasi status, dihitung dari data kelas (dipakai API dan halaman). */
function syaratOperasi(k, { jumlahSesi, akhirSesi10, presensi, sekarang, zona }) {
  const hariIni = tanggalDiZona(sekarang, zona);
  return {
    buka: k.status_kelas !== 'DRAF' ? { boleh: false }
      : jumlahSesi < JUMLAH_SESI
        ? { boleh: true, siap: false, kode: 'ERR_SESSIONS_INCOMPLETE', http: 422,
          alasan: `Baru ${jumlahSesi} dari ${JUMLAH_SESI} sesi terjadwal. Lengkapi jadwal 10 sesi dulu.` }
        : { boleh: true, siap: true },
    mulai: !['DIBUKA', 'KUOTA_PENUH'].includes(k.status_kelas) ? { boleh: false }
      : hariIni < k.tanggal_mulai
        ? { boleh: true, siap: false, kode: 'ERR_TOO_EARLY', http: 409,
          alasan: `Kelas baru bisa dimulai pada tanggal mulai, ${formatTanggal(k.tanggal_mulai)}.` }
        : { boleh: true, siap: true },
    selesaikan: k.status_kelas !== 'BERJALAN' ? { boleh: false }
      : !akhirSesi10 || sekarang < akhirSesi10
        ? { boleh: true, siap: false, kode: 'ERR_TOO_EARLY', http: 409,
          alasan: akhirSesi10
            ? `Kelas baru bisa diselesaikan setelah sesi ke-10 berakhir, ${formatWaktu(akhirSesi10, zona)}.`
            : 'Sesi ke-10 belum terjadwal.' }
        : presensi && presensi.kurang > 0
          ? { boleh: true, siap: false, kode: 'ERR_ATTENDANCE_INCOMPLETE', http: 422, alasan: alasanPresensi(presensi) }
          : { boleh: true, siap: true },
  };
}

/** "sesi 3, 7, dan 10" */
const daftarSesi = (nomor) => (nomor.length < 2 ? `sesi ${nomor[0]}`
  : `sesi ${nomor.slice(0, -1).join(', ')}${nomor.length > 2 ? ',' : ''} dan ${nomor.at(-1)}`);

function alasanPresensi({ kurang, sesiKurang }) {
  return `Presensi belum lengkap: ${kurang} catatan peserta belum diisi di ${daftarSesi(sesiKurang)}. `
    + 'Minta Instruktur melengkapi presensi semua sesi dulu, karena setelah kelas selesai presensi tidak bisa dicatat lagi.';
}

/**
 * Kekurangan presensi kelas: tiap peserta DISETUJUI wajib punya satu catatan (HADIR/IZIN/ALFA) di setiap
 * sesi 1–10. Dipakai syarat selesaikan(). @param db pool atau koneksi transaksi
 */
async function kekuranganPresensi(db, kelasId) {
  const rows = await db.query(
    `SELECT x.nomor_sesi,
            (SELECT COUNT(*) FROM pendaftaran d WHERE d.kelas_id = x.kelas_id AND d.status_pendaftaran = 'DISETUJUI')
            - (SELECT COUNT(*) FROM presensi p JOIN pendaftaran d ON d.pendaftaran_id = p.pendaftaran_id
                WHERE p.sesi_id = x.sesi_id AND d.status_pendaftaran = 'DISETUJUI') AS kurang
       FROM sesi_pelatihan x WHERE x.kelas_id = ? AND x.nomor_sesi <= ? ORDER BY x.nomor_sesi`, [kelasId, JUMLAH_SESI]);
  const sesiKurang = rows.filter((r) => Number(r.kurang) > 0);
  return { kurang: sesiKurang.reduce((n, r) => n + Number(r.kurang), 0), sesiKurang: sesiKurang.map((r) => r.nomor_sesi) };
}

const OPERASI = {
  buka: { kata: 'dibuka', aksi: 'BUKA_KELAS' },
  mulai: { kata: 'dimulai', aksi: 'MULAI_KELAS' },
  selesaikan: { kata: 'diselesaikan', aksi: 'SELESAIKAN_KELAS' },
};
const STATUS_TUJUAN = { buka: 'DIBUKA', mulai: 'BERJALAN', selesaikan: 'SELESAI' };

/**
 * buka() / mulai() / selesaikan() (G2 Gambar 6.9). Kunci baris kelas dulu (urutan kunci sama dengan
 * seleksi dan pendaftaran), periksa syarat, ubah status, audit. mulai() juga menolak otomatis sisa antrean.
 */
async function ubahStatus(pool, kelasId, operasi, { pelaku, sekarang, cfg }) {
  if (!Object.hasOwn(OPERASI, operasi)) throw new AppError(404, 'ERR_NOT_FOUND', 'Alamat API tidak ditemukan.');
  if (!Number.isSafeInteger(kelasId) || kelasId <= 0) throw galat.tidakAda();
  const zona = cfg.zonaWaktu;
  const waktu = keSql(sekarang);
  const op = OPERASI[operasi];
  return transaksi(pool, async (conn) => {
    const [k] = await conn.query(
      'SELECT kelas_id, status_kelas, tanggal_mulai, instruktur_id FROM kelas_pelatihan WHERE kelas_id = ? FOR UPDATE', [kelasId]);
    if (!k) throw galat.tidakAda();
    const sesi = await sesiTersimpan(conn, kelasId);
    const s10 = sesi.find((s) => s.nomor === JUMLAH_SESI);
    // Kunci FOR UPDATE di atas juga menahan batch-sync presensi kelas ini, jadi hitungan presensi tidak bergeser.
    const presensi = operasi === 'selesaikan' && k.status_kelas === 'BERJALAN' ? await kekuranganPresensi(conn, kelasId) : null;
    const syarat = syaratOperasi(k, { jumlahSesi: sesi.length, akhirSesi10: s10 ? s10.selesai : null, presensi, sekarang, zona })[operasi];
    if (!syarat.boleh) throw galat.transisi(k.status_kelas, op.kata);
    if (!syarat.siap) throw new AppError(syarat.http, syarat.kode, syarat.alasan);
    if (operasi === 'buka') await pastikanInstruktur(conn, k.instruktur_id);

    const tujuan = STATUS_TUJUAN[operasi];
    await conn.query('UPDATE kelas_pelatihan SET status_kelas = ? WHERE kelas_id = ?', [tujuan, kelasId]);
    await tulisAudit(conn, { penggunaId: pelaku.id, id: kelasId, aksi: op.aksi, sebelum: k.status_kelas, sesudah: tujuan, waktu });

    let ditolakOtomatis = 0;
    if (operasi === 'mulai') {
      // tolakSisaAntrean(): pendaftar yang masih DIAJUKAN ditolak oleh SISTEM (diputuskan_oleh NULL), seperti tolak otomatis kuota.
      const sisa = await conn.query(
        "SELECT pendaftaran_id FROM pendaftaran WHERE kelas_id = ? AND status_pendaftaran = 'DIAJUKAN' FOR UPDATE", [kelasId]);
      if (sisa.length) {
        await conn.query(
          `UPDATE pendaftaran SET status_pendaftaran = 'DITOLAK', alasan_penolakan = ?, diputuskan_oleh = NULL, diputuskan_pada = ?
            WHERE kelas_id = ? AND status_pendaftaran = 'DIAJUKAN'`, [ALASAN_KELAS_MULAI, waktu, kelasId]);
        await conn.batch(
          `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
           VALUES ('SISTEM', NULL, 'PENDAFTARAN', ?, 'TOLAK_OTOMATIS', 'DIAJUKAN', 'DITOLAK', ?, ?)`,
          sisa.map((s) => [s.pendaftaran_id, ALASAN_KELAS_MULAI, waktu]));
        ditolakOtomatis = sisa.length;
      }
    }
    return { kelas_id: kelasId, status_sebelum: k.status_kelas, status_kelas: tujuan, ditolak_otomatis: ditolakOtomatis };
  });
}

// ---------- Data halaman ----------

/** Instruktur aktif untuk pilihan di formulir. */
async function daftarInstruktur(pool) {
  return (await pool.query(
    "SELECT pengguna_id, nama FROM pengguna WHERE peran = 'INSTRUKTUR' AND aktif ORDER BY nama")).map((u) => ({ id: u.pengguna_id, nama: u.nama }));
}

/** Semua kelas untuk layar Kelola kelas, dengan jumlah sesi dan pendaftar. `status` = filter opsional. */
async function daftar(pool, { status: filter } = {}) {
  const pilih = URUT_STATUS.includes(filter) ? filter : '';
  const rows = await pool.query(`
    SELECT k.kelas_id, k.nama_kelas, k.jenis_keterampilan, k.status_kelas, k.kuota_maks, k.tanggal_mulai, k.tanggal_selesai,
           u.nama AS instruktur,
           (SELECT COUNT(*) FROM sesi_pelatihan s WHERE s.kelas_id = k.kelas_id) AS jumlah_sesi,
           (SELECT COUNT(*) FROM pendaftaran p WHERE p.kelas_id = k.kelas_id AND p.status_pendaftaran = 'DISETUJUI') AS disetujui,
           (SELECT COUNT(*) FROM pendaftaran p WHERE p.kelas_id = k.kelas_id AND p.status_pendaftaran = 'DIAJUKAN') AS diajukan
      FROM kelas_pelatihan k JOIN pengguna u ON u.pengguna_id = k.instruktur_id
     ${pilih ? 'WHERE k.status_kelas = ?' : ''}
     ORDER BY FIELD(k.status_kelas, 'DRAF', 'DIBUKA', 'KUOTA_PENUH', 'BERJALAN', 'SELESAI'), k.tanggal_mulai, k.kelas_id`,
  pilih ? [pilih] : []);
  const jumlah = Object.fromEntries((await pool.query(
    'SELECT status_kelas, COUNT(*) AS n FROM kelas_pelatihan GROUP BY status_kelas')).map((r) => [r.status_kelas, Number(r.n)]));
  return {
    filter: pilih,
    jumlah,
    kelas: rows.map((k) => ({
      id: k.kelas_id, nama: k.nama_kelas, jenis: k.jenis_keterampilan, status: k.status_kelas, kuota: k.kuota_maks,
      mulai: formatTanggal(k.tanggal_mulai), selesai: formatTanggal(k.tanggal_selesai), instruktur: k.instruktur,
      jumlahSesi: Number(k.jumlah_sesi), disetujui: Number(k.disetujui), diajukan: Number(k.diajukan),
    })),
  };
}

/** Satu kelas untuk formulir + tombol status. null bila tidak ada. */
async function detail(pool, kelasId, { cfg, sekarang }) {
  if (!Number.isSafeInteger(kelasId) || kelasId <= 0) return null;
  const zona = cfg.zonaWaktu;
  const [k] = await pool.query(`
    SELECT k.*, u.nama AS instruktur,
           (SELECT COUNT(*) FROM pendaftaran p WHERE p.kelas_id = k.kelas_id AND p.status_pendaftaran = 'DISETUJUI') AS disetujui,
           (SELECT COUNT(*) FROM pendaftaran p WHERE p.kelas_id = k.kelas_id AND p.status_pendaftaran = 'DIAJUKAN') AS diajukan
      FROM kelas_pelatihan k JOIN pengguna u ON u.pengguna_id = k.instruktur_id WHERE k.kelas_id = ?`, [kelasId]);
  if (!k) return null;
  const sesi = await sesiTersimpan(pool, kelasId);
  const s10 = sesi.find((s) => s.nomor === JUMLAH_SESI);
  const perNomor = new Map(sesi.map((s) => [s.nomor, s]));
  return {
    id: k.kelas_id,
    status: k.status_kelas,
    instruktur: k.instruktur,
    disetujui: Number(k.disetujui),
    diajukan: Number(k.diajukan),
    jumlahSesi: sesi.length,
    bolehUbah: STATUS_BOLEH_UBAH.includes(k.status_kelas),
    sudahDibuka: k.status_kelas !== 'DRAF',
    form: {
      nama_kelas: k.nama_kelas, jenis_keterampilan: k.jenis_keterampilan, deskripsi: k.deskripsi || '',
      tanggal_mulai: k.tanggal_mulai, tanggal_selesai: k.tanggal_selesai, kuota_maks: k.kuota_maks, instruktur_id: k.instruktur_id,
      sesi: Array.from({ length: JUMLAH_SESI }, (_, i) => {
        const s = perNomor.get(i + 1);
        return s
          ? { nomor: i + 1, tanggal: tanggalDiZona(s.mulai, zona), jam_mulai: jamDiZona(s.mulai, zona), jam_selesai: jamDiZona(s.selesai, zona),
            durasi_jp: s.durasi_jp, topik: s.topik || '' }
          : { nomor: i + 1, tanggal: '', jam_mulai: '', jam_selesai: '', durasi_jp: '', topik: '' };
      }),
    },
    totalJp: sesi.reduce((n, s) => n + s.durasi_jp, 0),
    syarat: syaratOperasi(k, { jumlahSesi: sesi.length, akhirSesi10: s10 ? s10.selesai : null,
      presensi: k.status_kelas === 'BERJALAN' ? await kekuranganPresensi(pool, kelasId) : null, sekarang, zona }),
  };
}

/** Isian kosong untuk kelas baru: kuota bawaan 30 (KD-03), 10 baris sesi. */
function formKosong() {
  return {
    nama_kelas: '', jenis_keterampilan: '', deskripsi: '', tanggal_mulai: '', tanggal_selesai: '', kuota_maks: KUOTA_MAKS, instruktur_id: '',
    sesi: Array.from({ length: JUMLAH_SESI }, (_, i) => ({ nomor: i + 1, tanggal: '', jam_mulai: '', jam_selesai: '', durasi_jp: '', topik: '' })),
  };
}

module.exports = {
  bersihkan, buat, ubah, ubahStatus, syaratOperasi, daftar, detail, daftarInstruktur, formKosong,
  ALASAN_KELAS_MULAI, JUMLAH_SESI, KUOTA_MAKS, URUT_STATUS,
};
