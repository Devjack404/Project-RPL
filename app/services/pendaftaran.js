// P-1.1 Pendaftaran (REQ-F01, REQ-F05 sebagian, REQ-D03, REQ-D04, REQ-D05).
// Semua aturan diperiksa ulang di server; waktu dari jam server, bukan dari HP.
const { AppError } = require('../lib/galat');
const aturan = require('../lib/aturan');
const keamanan = require('../lib/keamanan');
const { tanggalDiZona } = require('../lib/waktu');
const { transaksi, keSql, keDate } = require('../db/pool');

const galatIsian = (field, pesan) => new AppError(400, 'ERR_VALIDATION', pesan, { field });

/** Periksa bentuk isian. Mengembalikan data bersih atau melempar AppError. */
function bersihkanMasukan(body, cfg) {
  const b = body && typeof body === 'object' ? body : {};

  // Persetujuan diperiksa paling awal: data pribadi tidak diproses tanpa izin (REQ-F01 kriteria 3).
  if (b.persetujuan_data !== true) {
    throw new AppError(422, 'ERR_DATA_CONSENT_REQUIRED', 'Centang persetujuan data untuk melanjutkan.', { field: 'persetujuan_data' });
  }

  const kelasId = Number(b.kelas_id);
  if (!Number.isSafeInteger(kelasId) || kelasId <= 0) throw galatIsian('kelas_id', 'Pilih kelas pelatihan.');

  const nama = typeof b.nama === 'string' ? b.nama.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  if (nama.length < 2) throw galatIsian('nama', 'Nama lengkap wajib diisi.');
  if (nama.length > 100) throw galatIsian('nama', 'Nama paling banyak 100 karakter.');
  if (/[\p{Cc}<>]/u.test(nama) || !/\p{L}/u.test(nama)) throw galatIsian('nama', 'Nama hanya boleh berisi huruf dan tanda baca biasa.');

  const jk = b.jenis_kelamin;
  if (jk !== 'L' && jk !== 'P') throw galatIsian('jenis_kelamin', 'Pilih jenis kelamin.');

  const tanggalLahir = b.tanggal_lahir;
  if (!aturan.uraiTanggal(tanggalLahir)) throw galatIsian('tanggal_lahir', 'Tanggal lahir tidak valid.');

  const dusun = b.dusun_rw;
  if (!cfg.desa.dusunRw.includes(dusun)) throw galatIsian('dusun_rw', 'Pilih dusun/RW dari daftar.');

  const wa = aturan.normalisasiWa(b.no_wa);
  if (!wa) throw galatIsian('no_wa', 'Nomor WhatsApp tidak valid. Contoh: 081234567890.');

  const pin = b.pin;
  if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) throw galatIsian('pin', 'PIN harus 6 angka.');
  if (aturan.pinLemah(pin)) throw galatIsian('pin', 'PIN terlalu mudah ditebak. Hindari angka sama atau berurutan.');

  const nik = typeof b.nik === 'string' ? b.nik.trim() : '';
  return { kelasId, nama, jk, tanggalLahir, dusun, wa, pin, nik };
}

/**
 * Simpan pendaftaran baru berstatus DIAJUKAN.
 * @param {import('mariadb').Pool} pool akun aplikasi
 * @param {object} body isi JSON permintaan
 * @param {{ cfg: object, sekarang: Date, pelaku: { id: number, peran: string } | null }} konteks
 */
async function daftar(pool, body, { cfg, sekarang, pelaku }) {
  const m = bersihkanMasukan(body, cfg);
  const waktu = keSql(sekarang);

  // REQ-D04: pemeriksaan NIK (a)–(e) menolak, (f) hanya peringatan.
  const cek = aturan.periksaNik(m.nik, m.tanggalLahir, m.jk, cfg.desa.kodeKecamatan);
  if (!cek.ok) throw new AppError(400, 'ERR_INVALID_NIK', cek.pesan, { field: 'nik' });

  // REQ-D03: usia tahun penuh dari tanggal server (zona desa), 18–29.
  const hariIni = tanggalDiZona(sekarang, cfg.zonaWaktu);
  if (!aturan.usiaDiterima(m.tanggalLahir, hariIni)) {
    throw new AppError(400, 'ERR_AGE_OUT_OF_RANGE', aturan.PESAN.usia, { field: 'tanggal_lahir' });
  }

  const nikHash = keamanan.hashNik(m.nik, cfg.kunci.nikHmac);
  const dibantu = pelaku && pelaku.peran === 'SELEKTOR' ? pelaku : null;
  // Hash PIN di luar transaksi (Argon2 sengaja lambat).
  const pinHashBaru = await keamanan.hashRahasia(m.pin);

  const jalankan = () => transaksi(pool, async (conn) => {
    // Kunci baca baris kelas agar statusnya tidak berubah selama pendaftaran disimpan.
    const kelas = await conn.query(
      'SELECT kelas_id, nama_kelas, status_kelas FROM kelas_pelatihan WHERE kelas_id = ? LOCK IN SHARE MODE', [m.kelasId],
    );
    if (!kelas.length || kelas[0].status_kelas !== 'DIBUKA') {
      throw new AppError(409, 'ERR_CLASS_NOT_OPEN', 'Pendaftaran kelas ini sudah ditutup atau kelas tidak ditemukan.', { field: 'kelas_id' });
    }

    const ada = await conn.query(
      'SELECT peserta_id, kode_peserta, pin_hash FROM peserta WHERE nik_hash = ? FOR UPDATE', [nikHash],
    );
    let pesertaId;
    let kodePeserta;
    let pesertaBaru = false;
    if (ada.length) {
      pesertaId = ada[0].peserta_id;
      kodePeserta = ada[0].kode_peserta;
      const dobel = await conn.query('SELECT 1 FROM pendaftaran WHERE peserta_id = ? AND kelas_id = ?', [pesertaId, m.kelasId]);
      if (dobel.length) throw galatDobel(kelas[0].nama_kelas);
      // Keputusan sementara (G1 belum mengatur): NIK yang sudah punya kode peserta wajib memakai PIN lama.
      // Data lama (nama, WA, dusun) tidak ditimpa.
      if (!(await keamanan.cocokRahasia(m.pin, ada[0].pin_hash))) {
        throw new AppError(409, 'ERR_PIN_MISMATCH',
          'NIK ini sudah pernah mendaftar dan punya kode peserta. Masukkan PIN yang sama seperti pendaftaran sebelumnya, atau minta bantuan Selektor.',
          { field: 'pin' });
      }
    } else {
      const nikEnkripsi = keamanan.enkripsiNik(m.nik, cfg.kunci.nikEnkripsi);
      for (let coba = 0; ; coba += 1) {
        kodePeserta = keamanan.buatKodePeserta();
        try {
          const r = await conn.query(
            `INSERT INTO peserta (kode_peserta, pin_hash, nama, nik_enkripsi, nik_hash, nik_samaran, jenis_kelamin,
               tanggal_lahir, dusun_rw, no_wa, persetujuan_data_pada, dibuat_pada)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [kodePeserta, pinHashBaru, m.nama, nikEnkripsi, nikHash, aturan.samarkanNik(m.nik), m.jk,
              m.tanggalLahir, m.dusun, m.wa, waktu, waktu],
          );
          pesertaId = r.insertId;
          pesertaBaru = true;
          break;
        } catch (err) {
          // Kode peserta kembar (sangat jarang): buat ulang. NIK kembar karena balapan: lempar ke atas.
          if (err.code === 'ER_DUP_ENTRY' && /uq_peserta_kode/.test(err.message) && coba < 5) continue;
          throw err;
        }
      }
    }

    let pendaftaranId;
    try {
      const r = await conn.query(
        `INSERT INTO pendaftaran (peserta_id, kelas_id, created_at, status_pendaftaran, didaftarkan_oleh)
         VALUES (?, ?, ?, 'DIAJUKAN', ?)`,
        [pesertaId, m.kelasId, waktu, dibantu ? dibantu.id : null],
      );
      pendaftaranId = r.insertId;
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw galatDobel(kelas[0].nama_kelas);
      throw err;
    }

    // REQ-D05: catat di audit, tanpa NIK.
    await conn.query(
      `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
       VALUES (?, ?, 'PENDAFTARAN', ?, ?, NULL, 'DIAJUKAN', NULL, ?)`,
      [dibantu ? 'STAF' : 'PESERTA', dibantu ? dibantu.id : null, pendaftaranId,
        dibantu ? 'DAFTAR_DIBANTU' : 'DAFTAR', waktu],
    );

    const simpan = await conn.query('SELECT created_at FROM pendaftaran WHERE pendaftaran_id = ?', [pendaftaranId]);
    return {
      pendaftaran_id: pendaftaranId,
      status_pendaftaran: 'DIAJUKAN',
      created_at: keDate(simpan[0].created_at).toISOString(),
      kode_peserta: kodePeserta,
      peringatan: cek.peringatan,
      peserta_baru: pesertaBaru,
      nama_kelas: kelas[0].nama_kelas,
    };
  });

  // Dua pengajuan NIK baru yang sama tiba bersamaan. SELECT ... FOR UPDATE pada NIK yang belum ada hanya
  // memasang gap lock (keduanya boleh), lalu kedua INSERT saling menunggu: MariaDB membatalkan salah satu
  // dengan deadlock (1213), atau yang kalah menabrak UNIQUE nik_hash. Yang kalah diulang dan akan menemukan
  // peserta yang sudah ada (lalu ditolak dobel 409 atau diperiksa PIN-nya), bukan 500.
  for (let coba = 1; ; coba += 1) {
    try {
      return await jalankan();
    } catch (err) {
      const balapan = err.errno === 1213 || (err.code === 'ER_DUP_ENTRY' && /uq_peserta_nik_hash/.test(err.message));
      if (!balapan || coba >= 3) throw err;
    }
  }
}

function galatDobel(namaKelas) {
  return new AppError(409, 'ERR_DUPLICATE_REGISTRATION',
    `NIK yang diisi sudah dipakai mendaftar kelas ${namaKelas}. Satu orang hanya bisa mendaftar sekali di kelas yang sama. Cek status dengan kode peserta dan PIN.`,
    { field: 'nik' });
}

/**
 * Pendaftaran.undurkanDiri() · REQ-F08 (UC-10, P-1.3, G2 Gambar 6.10) · Pemuda pemilik pendaftaran.
 * Boleh dari DIAJUKAN atau DISETUJUI selama kelas belum SELESAI. Slot tidak diisi otomatis (tanpa daftar
 * cadangan; kelas KUOTA_PENUH tetap KUOTA_PENUH). Alasan boleh kosong dan hanya dicatat di audit (E-05 tidak
 * punya kolom alasan mundur). Pengaman: hasil yang sudah disahkan tidak bisa ditinggalkan (surat menempel padanya).
 * Pendaftaran orang lain atau yang tidak ada → 403 (jawaban sama).
 * @param {{ pesertaId: number, sekarang: Date }} konteks
 */
async function undurkanDiri(pool, pendaftaranId, body, { pesertaId, sekarang }) {
  const bukanMilik = () => new AppError(403, 'ERR_FORBIDDEN_OWNER', 'Data ini bukan milik Anda.');
  if (!Number.isSafeInteger(pendaftaranId) || pendaftaranId <= 0) throw bukanMilik();
  const b = body && typeof body === 'object' ? body : {};
  if (b.alasan !== undefined && b.alasan !== null && typeof b.alasan !== 'string') {
    throw galatIsian('alasan', 'Alasan berupa teks.');
  }
  const alasan = typeof b.alasan === 'string' ? b.alasan.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  if (alasan.length > 255) throw galatIsian('alasan', 'Alasan paling banyak 255 karakter.');
  if (/\d{16}/.test(alasan.replace(/[\s.-]/g, ''))) throw galatIsian('alasan', 'Alasan tidak boleh memuat NIK.');

  const [cari] = await pool.query('SELECT kelas_id, peserta_id FROM pendaftaran WHERE pendaftaran_id = ?', [pendaftaranId]);
  if (!cari || cari.peserta_id !== pesertaId) throw bukanMilik();
  const waktu = keSql(sekarang);

  return transaksi(pool, async (conn) => {
    // Urutan kunci sama dengan seleksi: baris kelas dulu, baru pendaftaran.
    const [k] = await conn.query('SELECT status_kelas FROM kelas_pelatihan WHERE kelas_id = ? FOR UPDATE', [cari.kelas_id]);
    const [d] = await conn.query(
      `SELECT d.status_pendaftaran, e.disahkan_oleh FROM pendaftaran d
         LEFT JOIN evaluasi_praktik e ON e.pendaftaran_id = d.pendaftaran_id
        WHERE d.pendaftaran_id = ? FOR UPDATE`, [pendaftaranId]);
    if (!['DIAJUKAN', 'DISETUJUI'].includes(d.status_pendaftaran)) {
      throw new AppError(409, 'ERR_INVALID_TRANSITION', 'Pendaftaran ini sudah ditolak atau sudah mundur, jadi tidak bisa mengundurkan diri.');
    }
    if (k.status_kelas === 'SELESAI') {
      throw new AppError(409, 'ERR_INVALID_TRANSITION', 'Kelas ini sudah selesai, jadi tidak bisa mengundurkan diri.');
    }
    if (d.disahkan_oleh !== null && d.disahkan_oleh !== undefined) {
      throw new AppError(409, 'ERR_RESULT_APPROVED', 'Hasil pelatihan Anda sudah disahkan, jadi tidak bisa mengundurkan diri.');
    }
    await conn.query("UPDATE pendaftaran SET status_pendaftaran = 'MENGUNDURKAN_DIRI' WHERE pendaftaran_id = ?", [pendaftaranId]);
    await conn.query(
      `INSERT INTO audit_log (aktor, pengguna_id, entitas, entitas_id, aksi, nilai_sebelum, nilai_sesudah, alasan, waktu_aksi)
       VALUES ('PESERTA', NULL, 'PENDAFTARAN', ?, 'UNDURKAN_DIRI', ?, 'MENGUNDURKAN_DIRI', ?, ?)`,
      [pendaftaranId, d.status_pendaftaran, alasan || null, waktu]);
    return { pendaftaran_id: pendaftaranId, status_sebelum: d.status_pendaftaran, status_pendaftaran: 'MENGUNDURKAN_DIRI' };
  });
}

module.exports = { daftar, bersihkanMasukan, undurkanDiri };
