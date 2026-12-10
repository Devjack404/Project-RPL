// Waktu server. Basis data menyimpan UTC; "hari ini" dan tampilan memakai zona desa (bawaan WIB).

/** Tanggal kalender 'YYYY-MM-DD' di zona tertentu. */
function tanggalDiZona(date, zona) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

const SINGKATAN_ZONA = { 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT' };

/** "10 Des 2026, 18.45 WIB" */
function formatWaktu(date, zona) {
  const teks = new Intl.DateTimeFormat('id-ID', {
    timeZone: zona, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(date);
  return `${teks} ${SINGKATAN_ZONA[zona] || zona}`.replace(/\s+pukul\s+/, ', ');
}

/** "5 Jan 2027" dari DATE 'YYYY-MM-DD'. */
function formatTanggal(teks) {
  const [y, m, d] = String(teks).slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(Date.UTC(y, m - 1, d)));
}

module.exports = { tanggalDiZona, formatWaktu, formatTanggal };
