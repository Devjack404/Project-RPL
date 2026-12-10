// DayaMuda · server prototipe UI (Express 5 + EJS). Belum ada basis data:
// semua halaman memakai data contoh dari lib/sample-data.js.
const path = require('node:path');
const express = require('express');
const { icon, iconSprite, iconUse } = require('./lib/icons');
const { status } = require('./lib/labels');
const data = require('./lib/sample-data');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');

// Helper yang tersedia di semua view.
app.locals.icon = icon;
app.locals.iconSprite = iconSprite;
app.locals.iconUse = iconUse;
app.locals.status = status;
app.locals.angka = (n, digit = 2) =>
  Number(n).toLocaleString('id-ID', { minimumFractionDigits: digit, maximumFractionDigits: digit });

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
app.get('/vendor/alpine.js', (req, res) => {
  res.set('Cache-Control', 'public, max-age=86400');
  res.sendFile(require.resolve('alpinejs/dist/cdn.min.js'));
});

// Membuat daftar chip "keadaan contoh" untuk pemilih prototipe.
const states = (base, current, list) =>
  list.map(([key, label]) => ({ href: key ? `${base}?contoh=${key}` : base, label, active: (current || '') === key }));

app.get('/', (req, res) => res.render('pages/index', { title: 'Prototipe' }));

app.get('/komponen', (req, res) => res.render('pages/komponen', {
  title: 'Komponen', DESA_OPSI: data.DESA.dusunRw.map((d) => ({ value: d, label: d })),
}));

// ---- Pendaftaran pemuda (publik) ----
app.get('/pendaftaran', (req, res) => {
  const contoh = req.query.contoh || '';
  const form = { kelas: '1', nama: '', nik: '', tanggal_lahir: '', jk: '', dusun: '', wa: '', persetujuan: false };
  const errors = {};
  let alert = null;
  const isi = { nama: 'Budi Santoso', jk: 'L', dusun: 'Dusun II / RW 03', wa: '081234567890' };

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
      // Lahir 14 Mar 2009 → 17 tahun saat didaftarkan (Des 2026). NIK digit 7–12 cocok (140309).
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
        text: 'Ada 3 pengajuan dari jaringan ini dalam 10 menit terakhir. Coba lagi beberapa menit lagi, atau minta bantuan Selektor.' };
      break;
    case 'wilayah':
      Object.assign(form, isi, { nik: '3374122810050012', tanggal_lahir: '2005-10-28', persetujuan: true });
      break;
    default:
      break;
  }

  res.render('pages/pendaftaran', {
    title: 'Daftar pelatihan', form, errors, alert, contoh, ...data,
    states: states('/pendaftaran', contoh, [
      ['', 'Kosong'], ['nik', 'NIK kurang angka'], ['nik-cocok', 'NIK tak cocok'], ['usia', 'Usia di luar 18–29'],
      ['wilayah', 'Wilayah beda'], ['duplikat', 'Sudah terdaftar'], ['persetujuan', 'Tanpa persetujuan'],
      ['batas', 'Batas pengajuan'], ['terkirim', 'Berhasil'],
    ]),
    scripts: ['/js/pages/pendaftaran.js'],
  });
});

// ---- Presensi instruktur ----
app.get('/instruktur/presensi', (req, res) => {
  const contoh = req.query.contoh || '';
  res.render('pages/presensi', {
    title: 'Presensi', contoh, ...data, sesiAktif: 8,
    states: states('/instruktur/presensi', contoh, [
      ['', 'Online'], ['offline', 'Offline · 5 tertahan'],
    ]),
    scripts: ['/js/pages/presensi.js'],
  });
});

// ---- Antrean seleksi (Selektor) ----
app.get('/selektor/antrean', (req, res) => {
  const contoh = req.query.contoh || '';
  res.render('pages/antrean', {
    title: 'Antrean seleksi', contoh, ...data, kelas: data.KELAS[0],
    states: states('/selektor/antrean', contoh, [
      ['', 'Normal'], ['kuota-409', 'Galat: kuota baru penuh'], ['sudah-diputuskan', 'Galat: sudah diputuskan'], ['kosong', 'Antrean kosong'],
    ]),
    scripts: ['/js/pages/antrean.js'],
  });
});

// ---- Status & surat pemuda ----
app.get('/pemuda/status', (req, res) => {
  const contoh = req.query.contoh || 'lulus';
  res.render('pages/status', {
    title: 'Status saya', contoh, ...data,
    states: states('/pemuda/status', contoh, [
      ['diajukan', 'Menunggu seleksi'], ['ditolak', 'Ditolak'], ['berjalan', 'Pelatihan berjalan'],
      ['menunggu', 'Menunggu pengesahan'], ['tidak-lulus', 'Tidak lulus'], ['lulus', 'Lulus + surat'],
    ]),
  });
});

app.use((req, res) => res.status(404).send('Halaman tidak ditemukan'));

app.listen(PORT, () => console.log(`DayaMuda prototipe: http://localhost:${PORT}`));
