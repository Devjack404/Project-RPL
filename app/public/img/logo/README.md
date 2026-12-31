# Logo DayaMuda

Digambar ulang sebagai vektor dari `rancangan/logo-lembar.png`. Tulisan sudah berupa path
(Google Sans Flex 700), jadi tidak butuh font.

| Berkas | Dipakai untuk |
|---|---|
| `dayamuda.svg` | Logo utama (simbol + tulisan) di latar terang |
| `dayamuda-terbalik.svg` | Di latar ungu tua `#4F378A` |
| `dayamuda-monokrom.svg` | Cetak hitam-putih, misalnya surat |
| `dayamuda-simbol*.svg` | Simbol saja, tiga versi yang sama |
| `favicon.svg`, `favicon.ico`, `favicon-16.png`, `favicon-32.png` | Ikon tab (tanpa urat daun) |
| `apple-touch-icon.png` | iPhone, 180 px |
| `ikon-192.png`, `ikon-512.png` | Ikon aplikasi (PWA) |
| `ikon-maskable-512.png` | Ikon Android yang dipotong bulat |
| `ikon*.svg` | Sumber ikon aplikasi |

Warna: ungu utama `#6750A4`, ungu tua `#4F378A`, ungu muda `#CFBCFF`, hitam `#1D1B20`.

## Terpasang

- Ikon tab dan ikon iPhone: `app/views/partials/head.ejs` (semua halaman).
- `dayamuda.svg`: kiri atas halaman awal (`bar.logo` di `top-app-bar.ejs`).

## Belum dipasang

Manifest PWA belum ada di aplikasi. Bila dibuat:

```json
"icons": [
  { "src": "/img/logo/ikon-192.png", "sizes": "192x192", "type": "image/png" },
  { "src": "/img/logo/ikon-512.png", "sizes": "512x512", "type": "image/png" },
  { "src": "/img/logo/ikon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
]
```
