/* Mengundurkan diri (REQ-F08, UC-10, P-1.3): POST /api/v1/pendaftaran/{id}/pengunduran-diri dengan alasan
   (boleh kosong). Setelah berhasil, halaman dimuat ulang agar status sesuai data server. */
(function () {
  'use strict';

  var PESAN_SIMPAN = 'dm.pesan';

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('mundur', function () {
      return {
        sibuk: false,
        id: null,
        kelas: '',
        alasan: '',

        init: function () {
          var pesan = sessionStorage.getItem(PESAN_SIMPAN);
          if (pesan) {
            sessionStorage.removeItem(PESAN_SIMPAN);
            setTimeout(function () { window.M3.snackbar(pesan); }, 300);
          }
        },

        tanya: function (id, kelas) {
          if (this.sibuk) return;
          this.id = id;
          this.kelas = kelas;
          this.alasan = '';
          window.M3.openDialog('dlg-mundur');
        },

        kirim: function (e) {
          if (!e.submitter || e.submitter.value !== 'ok' || !this.id) return;
          var self = this;
          self.sibuk = true;
          fetch('/api/v1/pendaftaran/' + encodeURIComponent(self.id) + '/pengunduran-diri', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ alasan: self.alasan.trim() }),
          }).then(function (res) {
            return res.json().catch(function () { return null; }).then(function (body) { return { res: res, body: body }; });
          }).then(function (r) {
            if (r.res.ok) {
              sessionStorage.setItem(PESAN_SIMPAN, 'Anda sudah mengundurkan diri dari ' + self.kelas + '.');
              window.location.reload();
              return;
            }
            self.sibuk = false;
            if (r.res.status === 401) { window.location.href = '/pemuda/masuk'; return; }
            var err = r.body && r.body.error;
            window.M3.snackbar(err ? err.message : 'Belum tersimpan. Coba lagi.');
          }).catch(function () {
            self.sibuk = false;
            window.M3.snackbar('Tidak bisa menghubungi server. Coba lagi.');
          });
        },
      };
    });
  });
})();
