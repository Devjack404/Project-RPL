// Peta kode status (enum di basis data/API) → label Bahasa Indonesia untuk layar.
// Kode mentah seperti TIDAK_LULUS tidak boleh tampil ke pengguna (REQ-N03).
// `chip` = kelas warna peran M3; selalu dipasangkan dengan ikon + teks, tidak hanya warna.
// Hanya lima nada (paket 1 tinjauan M3: warna status dikalemkan). Status keadaan kelas yang biasa
// (dibuka, berjalan) memakai nada info/netral agar warna kuat tersisa untuk hal yang perlu perhatian.
// `ink` = warna ikon/angka saja (untuk ubin ringkasan netral yang hanya mewarnai angka).

const NEUTRAL = 'bg-surface-container-high text-on-surface-variant';
const SUCCESS = 'bg-success-container text-on-success-container';
const WARNING = 'bg-warning-container text-on-warning-container';
const ERROR = 'bg-error-container text-on-error-container';
const INFO = 'bg-secondary-container text-on-secondary-container';

const STATUS = {
  // Presensi (E-06)
  HADIR: { label: 'Hadir', icon: 'check_circle', chip: SUCCESS, ink: 'text-success' },
  IZIN: { label: 'Izin', icon: 'event_busy', chip: WARNING, ink: 'text-warning' },
  ALFA: { label: 'Alfa', icon: 'cancel', chip: ERROR, ink: 'text-error' },
  BELUM_DIISI: { label: 'Belum diisi', icon: 'radio_button_unchecked', chip: NEUTRAL, ink: 'text-on-surface-variant' },

  // Pendaftaran (E-05)
  DIAJUKAN: { label: 'Menunggu seleksi', icon: 'schedule', chip: INFO },
  DISETUJUI: { label: 'Diterima', icon: 'check_circle', chip: SUCCESS },
  DITOLAK: { label: 'Ditolak', icon: 'cancel', chip: ERROR },
  MENGUNDURKAN_DIRI: { label: 'Mengundurkan diri', icon: 'logout', chip: NEUTRAL },

  // Kelulusan (E-07)
  LULUS: { label: 'Lulus', icon: 'school', chip: SUCCESS, ink: 'text-success' },
  TIDAK_LULUS: { label: 'Tidak lulus', icon: 'cancel', chip: ERROR, ink: 'text-error' },
  BELUM_DAPAT_DIEVALUASI: { label: 'Data belum lengkap', icon: 'pending', chip: NEUTRAL, ink: 'text-on-surface-variant' },
  MENUNGGU_PENGESAHAN: { label: 'Menunggu pengesahan', icon: 'hourglass_top', chip: INFO },

  // Kelas (E-03)
  DRAF: { label: 'Draf', icon: 'edit_note', chip: NEUTRAL },
  DIBUKA: { label: 'Pendaftaran dibuka', icon: 'how_to_reg', chip: INFO },
  KUOTA_PENUH: { label: 'Kuota penuh', icon: 'groups', chip: WARNING },
  BERJALAN: { label: 'Sedang berjalan', icon: 'timelapse', chip: NEUTRAL },
  SELESAI: { label: 'Selesai', icon: 'done_all', chip: NEUTRAL },

  // Surat (E-08)
  TERBIT: { label: 'Terbit', icon: 'description', chip: SUCCESS },
  DIBATALKAN: { label: 'Dibatalkan', icon: 'block', chip: ERROR },
};

function status(code) {
  return STATUS[code] || { label: code, icon: 'info', chip: NEUTRAL, ink: 'text-on-surface-variant' };
}

module.exports = { STATUS, status };
