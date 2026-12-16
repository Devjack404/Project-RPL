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

/** "Kamis, 28 Jan 2027 · 08.00–11.00 WIB" untuk jadwal sesi (mulai/selesai: Date). */
function formatSesi(mulai, selesai, zona) {
  const hari = new Intl.DateTimeFormat('id-ID', { timeZone: zona, weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }).format(mulai);
  const jam = (d) => new Intl.DateTimeFormat('id-ID', { timeZone: zona, hour: '2-digit', minute: '2-digit' }).format(d);
  return `${hari} · ${jam(mulai)}–${jam(selesai)} ${SINGKATAN_ZONA[zona] || zona}`;
}

/** "5 Januari 2027" dari DATE 'YYYY-MM-DD' (untuk surat). */
function formatTanggalPanjang(teks) {
  const [y, m, d] = String(teks).slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(Date.UTC(y, m - 1, d)));
}

/** "5 Jan" untuk chip sesi. */
function formatTanggalPendek(date, zona) {
  return new Intl.DateTimeFormat('id-ID', { timeZone: zona, day: 'numeric', month: 'short' }).format(date);
}

/** "08:00" (jam:menit 24 jam) dari Date di zona tertentu; untuk isian <input type="time">. */
function jamDiZona(date, zona) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: zona, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).format(date);
}

/**
 * Tanggal 'YYYY-MM-DD' + jam 'HH:MM' menurut jam dinding di zona desa → Date (UTC).
 * Contoh: ('2027-01-05', '08:00', 'Asia/Jakarta') → 2027-01-05T01:00:00Z.
 */
function dariZona(tanggal, jam, zona) {
  const [y, m, d] = tanggal.split('-').map(Number);
  const [h, mi] = jam.split(':').map(Number);
  const tebak = Date.UTC(y, m - 1, d, h, mi);
  const geser = (t) => {
    const b = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: zona, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(new Date(t)).map((p) => [p.type, p.value]));
    return Date.UTC(+b.year, +b.month - 1, +b.day, +b.hour, +b.minute) - t;
  };
  const kira = tebak - geser(tebak);
  return new Date(tebak - geser(kira));
}

module.exports = {
  tanggalDiZona, formatWaktu, formatTanggal, formatTanggalPanjang, formatSesi, formatTanggalPendek, jamDiZona, dariZona, SINGKATAN_ZONA,
};
