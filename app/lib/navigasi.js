// Navigasi utama per peran untuk layar medium/expanded (navigation rail / drawer M3).
// Di layar compact (< 600 px) halaman tetap memakai top app bar + bottom navigation yang sudah ada.
// Hanya tujuan yang benar-benar ada halamannya.
const TUJUAN = {
  antrean: { href: '/selektor/antrean', label: 'Antrean', icon: 'fact_check' },
  daftarkan: { href: '/pendaftaran', label: 'Daftarkan', icon: 'person_add' },
  pin: { href: '/selektor/peserta', label: 'Ganti PIN', icon: 'lock_reset' },
  presensi: { href: '/instruktur/presensi', label: 'Presensi', icon: 'how_to_reg' },
  nilai: { href: '/instruktur/nilai', label: 'Nilai', icon: 'grading' },
  kelulusan: { href: '/pengurus/kelulusan', label: 'Kelulusan', icon: 'verified' },
  audit: { href: '/pengurus/audit', label: 'Audit', icon: 'history' },
  kelas: { href: '/pengurus/kelas', label: 'Kelas', icon: 'school' },
  suratPengurus: { href: '/pengurus/surat', label: 'Surat', icon: 'description' },
  laporan: { href: '/pengurus/laporan', label: 'Laporan', icon: 'summarize' },
  beranda: { href: '#pendaftaran', label: 'Beranda', icon: 'home' },
  kehadiran: { href: '#kehadiran', label: 'Kehadiran', icon: 'fact_check' },
  surat: { href: '#surat', label: 'Surat', icon: 'description' },
};

const MENU = {
  SELEKTOR: ['antrean', 'daftarkan', 'pin'],
  INSTRUKTUR: ['presensi', 'nilai', 'kelulusan'],
  PENGURUS: ['kelas', 'antrean', 'kelulusan', 'suratPengurus', 'laporan', 'audit'],
  PEMUDA: ['beranda', 'kehadiran', 'surat'],
};

/** navUtama('INSTRUKTUR', 'nilai', { kelas: 3 }) → { items: [{ href, label, icon, active }] }
 *  `kelas` meneruskan kelas yang sedang dibuka ke halaman staf lain. */
function navUtama(peran, aktif, { kelas } = {}) {
  const kunci = MENU[peran] || [];
  const items = kunci.map((k) => {
    const t = TUJUAN[k];
    const bawaKelas = kelas && ['presensi', 'nilai', 'kelulusan'].includes(k);
    return { ...t, href: bawaKelas ? `${t.href}?kelas=${kelas}` : t.href, active: k === aktif };
  });
  return { items };
}

module.exports = { navUtama };
