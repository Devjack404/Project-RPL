/* Ganti PIN peserta yang lupa PIN (REQ-F06, keputusan sementara di luar G1).
   Peserta mengetik PIN baru dua kali di perangkat Selektor; dikirim ke PUT /api/v1/peserta/{id}/pin.
   PIN tidak pernah disimpan di halaman: kolom dikosongkan setiap dialog ditutup. */
(function () {
  'use strict';

  var BANTUAN = { pin_baru: 'Hindari angka sama atau berurutan.', ulangi_pin: 'Ketik PIN yang sama sekali lagi.' };

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('gantiPin', function (cfg) {
      return {
        nama: cfg.nama,
        pin: '',
        ulangi: '',
        sibuk: false,
        galatUmum: '',

        buka: function () {
          if (this.sibuk) return;
          this.kosongkan();
          window.M3.openDialog('dlg-pin');
          var self = this;
          setTimeout(function () { if (self.$refs.pin) self.$refs.pin.focus(); }, 50);
        },

        tutup: function () {
          if (!this.sibuk) this.kosongkan();
        },

        kosongkan: function () {
          this.pin = '';
          this.ulangi = '';
          this.galatUmum = '';
          this.tandai('pin_baru', null);
          this.tandai('ulangi_pin', null);
        },

        tandai: function (field, pesan) {
          var el = document.querySelector('#dlg-pin [data-field="' + field + '"]');
          if (!el) return;
          el.classList.toggle('field-error', !!pesan);
          el.querySelector('[data-support]').textContent = pesan || BANTUAN[field];
          var input = el.querySelector('input');
          if (pesan) input.setAttribute('aria-invalid', 'true');
          else input.removeAttribute('aria-invalid');
        },

        gagal: function (field, pesan) {
          this.tandai('pin_baru', null);
          this.tandai('ulangi_pin', null);
          this.tandai(field, pesan);
          // PIN salah ketik: kosongkan kolom yang salah (dan kolom ulangi) supaya diketik ulang dari awal.
          this.ulangi = '';
          if (field === 'pin_baru') this.pin = '';
          var ref = field === 'pin_baru' ? this.$refs.pin : this.$refs.ulangi;
          if (ref) ref.focus();
        },

        simpan: function (e) {
          if (!e.submitter || e.submitter.value !== 'ok') return; // Batal
          e.preventDefault(); // dialog tetap terbuka sampai server menjawab
          if (this.sibuk) return;
          this.galatUmum = '';
          if (!/^\d{6}$/.test(this.pin)) { this.gagal('pin_baru', 'PIN baru harus 6 angka.'); return; }
          if (this.ulangi !== this.pin) { this.gagal('ulangi_pin', 'PIN yang diulang tidak sama. Ketik ulang keduanya.'); this.pin = ''; this.$refs.pin.focus(); return; }

          var self = this;
          self.sibuk = true;
          fetch('/api/v1/peserta/' + encodeURIComponent(cfg.id) + '/pin', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ pin_baru: self.pin, ulangi_pin: self.ulangi }),
          }).then(function (res) {
            return res.json().catch(function () { return null; }).then(function (body) { return { res: res, body: body }; });
          }).then(function (r) {
            self.sibuk = false;
            var err = r.body && r.body.error;
            if (r.res.ok && r.body && r.body.data) {
              self.kosongkan();
              window.M3.closeDialog('dlg-pin', 'ok');
              if (self.$refs.terakhir) self.$refs.terakhir.textContent = 'Baru saja diganti.';
              window.M3.snackbar('PIN ' + self.nama + ' sudah diganti dan login dibuka. Minta ia masuk dengan PIN baru.');
              return;
            }
            if (r.res.status === 401) {
              window.location.href = '/staf/masuk?ke=' + encodeURIComponent(window.location.pathname);
              return;
            }
            if (err && (err.field === 'pin_baru' || err.field === 'ulangi_pin')) {
              if (err.field === 'ulangi_pin') self.pin = '';
              self.gagal(err.field, err.message);
              if (err.field === 'ulangi_pin' && self.$refs.pin) self.$refs.pin.focus();
              return;
            }
            self.galatUmum = err ? err.message : 'PIN belum tersimpan. Coba lagi.';
          }).catch(function () {
            self.sibuk = false;
            self.galatUmum = 'Tidak bisa menghubungi server. PIN belum tersimpan.';
          });
        },
      };
    });
  });
})();
