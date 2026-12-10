// Uji unit middleware peran (G1 5.3): 401 tanpa login, 403 untuk peran lain.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { wajibPeran } = require('../middleware/peran');
const { penanganGalat } = require('../middleware/galat');

function appUji(pengguna) {
  const app = express();
  app.use((req, res, next) => { req.pengguna = pengguna; next(); });
  app.get('/api/v1/seleksi', wajibPeran('SELEKTOR'), (req, res) => res.json({ ok: true }));
  app.use(penanganGalat({ error() {} }));
  return new Promise((ok) => {
    const s = app.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}`, s }));
  });
}

for (const [label, pengguna, status, kode] of [
  ['tanpa login → 401', null, 401, 'ERR_UNAUTHORIZED_SESSION'],
  ['Instruktur ke rute Selektor → 403', { id: 1, peran: 'INSTRUKTUR' }, 403, 'ERR_FORBIDDEN_ROLE'],
  ['Selektor → 200', { id: 2, peran: 'SELEKTOR' }, 200, null],
]) {
  test(`wajibPeran: ${label}`, async () => {
    const { url, s } = await appUji(pengguna);
    try {
      const r = await fetch(url + '/api/v1/seleksi');
      assert.equal(r.status, status);
      if (kode) assert.equal((await r.json()).error.code, kode);
    } finally { s.close(); }
  });
}
