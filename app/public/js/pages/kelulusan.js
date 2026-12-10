/* Pengesahan kelulusan (REQ-D02 P-3.4): POST /api/v1/kelas/{id}/pengesahan dengan versi rekap
   yang sedang dilihat. Bila data berubah sejak halaman dibuka, server menolak (409) dan halaman dimuat ulang. */
(function () {
  'use strict';

  var PESAN_SIMPAN = 'dm.pesan';

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('kelulusan', function (cfg) {
      return {
        sibuk: false,
        galat: { isi: '' },

        init: function () {
          var pesan = sessionStorage.getItem(PESAN_SIMPAN);
          if (pesan) {
            sessionStorage.removeItem(PESAN_SIMPAN);
            setTimeout(function () { window.M3.snackbar(pesan); }, 300);
          }
        },

        buka: function () {
          if (!this.sibuk) window.M3.openDialog('dlg-sahkan');
        },

        muatUlang: function () { window.location.reload(); },

        sahkan: function (e) {
          if (!e.submitter || e.submitter.value !== 'ok') return;
          var self = this;
          self.sibuk = true;
          fetch('/api/v1/kelas/' + encodeURIComponent(cfg.kelasId) + '/pengesahan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ versi_rekap: cfg.versi }),
          }).then(function (res) {
            return res.json().catch(function () { return null; }).then(function (body) { return { res: res, body: body }; });
          }).then(function (r) {
            var data = r.body && r.body.data;
            var err = r.body && r.body.error;
            if (r.res.ok && data) {
              sessionStorage.setItem(PESAN_SIMPAN, 'Hasil disahkan: ' + data.lulus + ' lulus, ' + data.tidak_lulus + ' tidak lulus.');
              window.location.reload();
              return;
            }
            self.sibuk = false;
            if (r.res.status === 401) {
              window.location.href = '/masuk?ke=' + encodeURIComponent(window.location.pathname + window.location.search);
              return;
            }
            if (r.res.status === 409) {
              self.galat = { isi: err ? err.message : 'Data kelas berubah.' };
              setTimeout(function () { window.M3.openDialog('dlg-galat'); }, 250);
              return;
            }
            window.M3.snackbar(err ? err.message : 'Pengesahan belum tersimpan. Coba lagi.');
          }).catch(function () {
            self.sibuk = false;
            window.M3.snackbar('Tidak bisa menghubungi server. Pengesahan belum tersimpan.');
          });
        },
      };
    });
  });
})();
