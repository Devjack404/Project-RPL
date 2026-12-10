/* Service Worker DayaMuda (REQ-N02): halaman presensi tetap terbuka tanpa sinyal.
   - Berkas aplikasi (CSS, JS, Alpine, idb): disimpan saat dipasang, lalu stale-while-revalidate.
   - Halaman /instruktur/presensi: network-first; salinan terakhir dipakai saat offline.
     Salinan hanya berisi nama peserta dan status, tanpa NIK (REQ-N01). Dihapus saat membuka /masuk (keluar).
   - Permintaan lain (API, halaman lain) tidak disentuh: presensi tertahan disimpan di IndexedDB, bukan di sini. */
const VERSI = 'v1';
const ASET = `dm-aset-${VERSI}`;
const HALAMAN = 'dm-halaman';
const DAFTAR_ASET = ['/css/app.css', '/js/m3.js', '/js/pages/presensi.js', '/vendor/alpine.js', '/vendor/idb.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(ASET).then((c) => c.addAll(DAFTAR_ASET)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dm-aset-') && k !== ASET).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate' && url.pathname === '/instruktur/presensi') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        // Simpan hanya halaman presensi yang benar (bukan alihan ke /masuk atau 403).
        if (res.ok && !res.redirected) {
          const salin = res.clone();
          caches.open(HALAMAN).then((c) => c.put(url.pathname + url.search, salin));
        }
        return res;
      } catch {
        const c = await caches.open(HALAMAN);
        return (await c.match(url.pathname + url.search)) || (await c.match(req, { ignoreSearch: true }))
          || new Response('Tidak ada sinyal dan halaman ini belum pernah dibuka di HP ini.', {
            status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
      }
    })());
    return;
  }

  if (DAFTAR_ASET.includes(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(ASET);
      const simpan = await c.match(url.pathname);
      const baru = fetch(req).then((res) => { if (res.ok) c.put(url.pathname, res.clone()); return res; }).catch(() => null);
      return simpan || (await baru) || Response.error();
    })());
  }
});
