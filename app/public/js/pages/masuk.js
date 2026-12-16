/* Login staf (UC-01): kirim JSON ke POST /api/v1/auth/masuk-staf (G2). Sesi disimpan di cookie HttpOnly,
   jadi halaman ini tidak pernah memegang token. */
(function () {
  'use strict';

  // Setelah keluar: hapus salinan halaman presensi (berisi nama peserta) dari HP.
  // Presensi yang belum terkirim tetap di IndexedDB agar tidak hilang (P-2: sesi habis, data aman).
  if (window.caches) window.caches.delete('dm-halaman').catch(function () {});

  var BERANDA = { SELEKTOR: '/selektor/antrean', PENGURUS: '/selektor/antrean', INSTRUKTUR: '/instruktur/presensi' };

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('masuk', function (cfg) {
      return {
        username: '',
        sandi: '',
        galat: '',
        mengirim: false,

        kirim: function () {
          var self = this;
          if (!self.username.trim() || !self.sandi) {
            self.tampilkan('Isi nama pengguna dan sandi.');
            return;
          }
          self.mengirim = true;
          self.galat = '';
          fetch('/api/v1/auth/masuk-staf', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ username: self.username, sandi: self.sandi }),
          }).then(function (res) {
            return res.json().catch(function () { return null; }).then(function (body) { return { res: res, body: body }; });
          }).then(function (r) {
            if (r.res.ok && r.body && r.body.data) {
              window.location.href = cfg.ke || BERANDA[r.body.data.peran] || '/';
              return;
            }
            self.mengirim = false;
            self.sandi = '';
            self.tampilkan(r.body && r.body.error ? r.body.error.message : 'Gagal masuk. Coba lagi.');
          }).catch(function () {
            self.mengirim = false;
            self.tampilkan('Tidak bisa menghubungi server. Periksa sinyal lalu coba lagi.');
          });
        },

        tampilkan: function (pesan) {
          var self = this;
          self.galat = pesan;
          self.$nextTick(function () { if (self.$refs.galat) self.$refs.galat.focus(); });
        },
      };
    });
  });
})();
