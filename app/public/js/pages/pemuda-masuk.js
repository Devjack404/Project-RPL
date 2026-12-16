/* Login Pemuda (REQ-F06): kirim JSON ke POST /api/v1/auth/masuk-peserta (G2). Sesi disimpan di cookie HttpOnly. */
(function () {
  'use strict';

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('masukPemuda', function () {
      return {
        kode: '',
        pin: '',
        galat: '',
        mengirim: false,

        kirim: function () {
          var self = this;
          if (!self.kode.trim() || !self.pin) { self.tampilkan('Isi kode peserta dan PIN.'); return; }
          if (!/^\d{6}$/.test(self.pin)) { self.tampilkan('PIN berupa 6 angka.'); return; }
          self.mengirim = true;
          self.galat = '';
          fetch('/api/v1/auth/masuk-peserta', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ kode_peserta: self.kode, pin: self.pin }),
          }).then(function (res) {
            return res.json().catch(function () { return null; }).then(function (body) { return { res: res, body: body }; });
          }).then(function (r) {
            if (r.res.ok && r.body && r.body.data) { window.location.href = '/pemuda/status'; return; }
            self.mengirim = false;
            self.pin = '';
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
