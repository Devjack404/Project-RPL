# DayaMuda · prototipe UI mobile

Express + EJS + Tailwind (token Material Design 3) + Alpine.js. Belum ada backend; data contoh di `lib/sample-data.js`.

```bash
npm install
npm run dev        # bangun CSS + server dengan watch → http://localhost:3000
```

- Token warna: `npm run tokens` membangkitkan `theme/m3-colors.json` dari seed `#0061A4` (+ success/warning).
- Komponen (partial EJS): `views/partials/` · katalog di `/komponen`.
- Label status Bahasa Indonesia: `lib/labels.js` (kode enum tidak tampil ke pengguna).
- Halaman: `/pendaftaran`, `/instruktur/presensi`, `/selektor/antrean`, `/pemuda/status` (pakai chip "keadaan contoh" di atas tiap halaman).
