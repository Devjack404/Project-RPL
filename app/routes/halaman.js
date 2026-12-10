// Halaman EJS. Pendaftaran sudah tersambung ke basis data; halaman lain masih memakai
// data contoh dari lib/sample-data.js sampai slice berikutnya.
const express = require('express');
const data = require('../lib/sample-data');
const { kelasPublik } = require('../services/kelas');
const { formatWaktu } = require('../lib/waktu');

// Membuat daftar chip "keadaan contoh" untuk pemilih prototipe.
const states = (base, current, list) =>
  list.map(([key, label]) => ({ href: key ? `${base}?contoh=${key}` : base, label, active: (current || '') === key }));

function halamanRouter({ pool, cfg }) {
  const r = express.Router();

  r.get('/', (req, res) => res.render('pages/index', { title: 'Prototipe' }));

  r.get('/komponen', (req, res) => res.render('pages/komponen', {
    title: 'Komponen', DESA_OPSI: data.DESA.dusunRw.map((d) => ({ value: d, label: d })),
  }));

  // ---- Pendaftaran pemuda (publik) ----
  r.get('/pendaftaran', async (req, res, next) => {
    try {
      const KELAS = await kelasPublik(pool);
      const pertamaDibuka = KELAS.find((k) => k.status === 'DIBUKA');
      const contoh = req.query.contoh || '';
      const form = { kelas: pertamaDibuka ? String(pertamaDibuka.id) : '', nama: '', nik: '', tanggal_lahir: '', jk: '', dusun: '', wa: '', persetujuan: false };
      const errors = {};
      let alert = null;
      if (contoh === 'terkirim') return res.redirect('/pendaftaran/terkirim?contoh=1');
      const isi = { nama: 'Budi Santoso', jk: 'L', dusun: 'Dusun II / RW 03', wa: '081234567890' };

      // Keadaan contoh untuk meninjau tampilan galat (prototipe); pemeriksaan sebenarnya di server.
      switch (contoh) {
        case 'nik':
          Object.assign(form, isi, { nik: '330212281005001', tanggal_lahir: '2005-10-28', persetujuan: true });
          errors.nik = 'NIK harus 16 angka. Yang terisi baru 15 angka.';
          break;
        case 'nik-cocok':
          Object.assign(form, isi, { nik: '3302122810050012', tanggal_lahir: '2005-10-18', persetujuan: true });
          errors.nik = 'Tanggal lahir di NIK tidak cocok dengan tanggal lahir atau jenis kelamin yang diisi. Periksa lagi KTP/KK.';
          break;
        case 'usia':
          Object.assign(form, isi, { nik: '3302121403090012', tanggal_lahir: '2009-03-14', persetujuan: true });
          errors.tanggal_lahir = 'Pendaftar wajib berusia 18 hingga 29 tahun.';
          break;
        case 'duplikat':
          Object.assign(form, isi, { nik: '3302122810050012', tanggal_lahir: '2005-10-28', persetujuan: true });
          alert = { tone: 'error', icon: 'error', title: 'Sudah terdaftar di kelas ini',
            text: 'NIK yang diisi sudah dipakai mendaftar kelas Menjahit Dasar. Satu orang hanya bisa mendaftar sekali di kelas yang sama. Cek status dengan kode peserta dan PIN.' };
          break;
        case 'persetujuan':
          Object.assign(form, isi, { nik: '3302122810050012', tanggal_lahir: '2005-10-28' });
          errors.persetujuan = 'Centang persetujuan data untuk melanjutkan.';
          break;
        case 'batas':
          Object.assign(form, isi, { nik: '3302122810050012', tanggal_lahir: '2005-10-28', persetujuan: true });
          alert = { tone: 'error', icon: 'schedule', title: 'Terlalu banyak pengajuan',
            text: `Ada ${cfg.batasDaftar.maks} pengajuan dari jaringan ini dalam ${cfg.batasDaftar.menit} menit terakhir. Coba lagi sebentar lagi, atau minta bantuan Selektor.` };
          break;
        case 'wilayah':
          Object.assign(form, isi, { nik: '3374122810050012', tanggal_lahir: '2005-10-28', persetujuan: true });
          break;
        default:
          break;
      }

      return res.render('pages/pendaftaran', {
        title: 'Daftar pelatihan', form, errors, alert, contoh, KELAS, DESA: cfg.desa, terima: null,
        states: states('/pendaftaran', contoh, [
          ['', 'Kosong'], ['nik', 'NIK kurang angka'], ['nik-cocok', 'NIK tak cocok'], ['usia', 'Usia di luar 18–29'],
          ['wilayah', 'Wilayah beda'], ['duplikat', 'Sudah terdaftar'], ['persetujuan', 'Tanpa persetujuan'],
          ['batas', 'Batas pengajuan'], ['terkirim', 'Berhasil'],
        ]),
        scripts: ['/js/pages/pendaftaran.js'],
      });
    } catch (err) { return next(err); }
  });

  // Tanda terima: diambil dari sesi agar kode peserta tidak lewat alamat URL.
  r.get('/pendaftaran/terkirim', (req, res) => {
    let t = req.session && req.session.tandaTerima;
    if (!t && req.query.contoh) {
      t = { kode_peserta: data.PEMUDA.kode, nama: data.PEMUDA.nama, nama_kelas: 'Menjahit Dasar', created_at: '2026-12-10T11:45:00.000Z', peringatan: [] };
    }
    if (!t) return res.redirect('/pendaftaran');
    res.set('Cache-Control', 'no-store');
    return res.render('pages/pendaftaran', {
      title: 'Pendaftaran terkirim', contoh: 'terkirim', form: {}, errors: {}, alert: null, KELAS: [], DESA: cfg.desa,
      terima: { ...t, waktu: formatWaktu(new Date(t.created_at), cfg.zonaWaktu) },
      states: states('/pendaftaran', 'terkirim', [['', 'Kosong'], ['terkirim', 'Berhasil']]),
    });
  });

  // ---- Presensi instruktur (masih data contoh) ----
  r.get('/instruktur/presensi', (req, res) => {
    const contoh = req.query.contoh || '';
    res.render('pages/presensi', {
      title: 'Presensi', contoh, ...data, sesiAktif: 8,
      states: states('/instruktur/presensi', contoh, [
        ['', 'Online'], ['offline', 'Offline · 5 tertahan'],
      ]),
      scripts: ['/js/pages/presensi.js'],
    });
  });

  // ---- Antrean seleksi (masih data contoh) ----
  r.get('/selektor/antrean', (req, res) => {
    const contoh = req.query.contoh || '';
    res.render('pages/antrean', {
      title: 'Antrean seleksi', contoh, ...data, kelas: data.KELAS[0],
      states: states('/selektor/antrean', contoh, [
        ['', 'Normal'], ['kuota-409', 'Galat: kuota baru penuh'], ['sudah-diputuskan', 'Galat: sudah diputuskan'], ['kosong', 'Antrean kosong'],
      ]),
      scripts: ['/js/pages/antrean.js'],
    });
  });

  // ---- Status & surat pemuda (masih data contoh) ----
  r.get('/pemuda/status', (req, res) => {
    const contoh = req.query.contoh || 'lulus';
    res.render('pages/status', {
      title: 'Status saya', contoh, ...data,
      states: states('/pemuda/status', contoh, [
        ['diajukan', 'Menunggu seleksi'], ['ditolak', 'Ditolak'], ['berjalan', 'Pelatihan berjalan'],
        ['menunggu', 'Menunggu pengesahan'], ['tidak-lulus', 'Tidak lulus'], ['lulus', 'Lulus + surat'],
      ]),
    });
  });

  return r;
}

module.exports = { halamanRouter };
