/* Pengesahan dan surat (G2 Gambar 6.7, "UI Evaluasi & Surat"):
   - Sahkan hasil satu peserta: POST /api/v1/evaluasi/{pendaftaran_id}/pengesahan. Server menghitung ulang status
     dari data terbaru; data belum lengkap → 422 ERR_EVALUATION_INCOMPLETE.
   - Terbitkan surat peserta LULUS yang sudah sah: POST /api/v1/surat { pendaftaran_id }.
   - Batalkan surat yang sudah terbit (halaman Surat): POST /api/v1/surat/{surat_id}/pembatalan { alasan }, alasan wajib.
   Setelah berhasil, halaman dimuat ulang agar status, kunci, dan tombol sesuai data server. */
(function () {
  'use strict';

  var PESAN_SIMPAN = 'dm.pesan';

  var AKSI = {
    sahkan: {
      dialog: 'dlg-sahkan',
      url: function (id) { return '/api/v1/evaluasi/' + encodeURIComponent(id) + '/pengesahan'; },
      body: function () { return {}; },
      tanya: function (nama) {
        return 'Status ' + nama + ' dihitung ulang dari presensi dan nilai terbaru, lalu disahkan atas nama Anda. '
          + 'Setelah disahkan, nilai dan presensi peserta ini tidak bisa diubah lagi.';
      },
      sukses: function (data, nama) { return 'Hasil ' + nama + ' disahkan: ' + data.tampil.label + '.'; },
      gagal: 'Pengesahan belum tersimpan. Coba lagi.',
    },
    terbitkan: {
      dialog: 'dlg-terbitkan',
      url: function () { return '/api/v1/surat'; },
      body: function (id) { return { pendaftaran_id: id }; },
      tanya: function (nama) {
        return 'Surat Keterangan Hasil Pelatihan untuk ' + nama + ' diberi nomor registrasi berikutnya dan bisa diunduh peserta. '
          + 'Penerbitan tercatat atas nama Anda.';
      },
      sukses: function (data, nama) { return 'Surat ' + nama + ' terbit: ' + data.nomor_registrasi + '.'; },
      gagal: 'Surat belum terbit. Coba lagi.',
    },
    batalkan: {
      dialog: 'dlg-batalkan',
      perluAlasan: true,
      url: function (id, surat) { return '/api/v1/surat/' + encodeURIComponent(surat.id) + '/pembatalan'; },
      body: function (id, alasan) { return { alasan: alasan }; },
      tanya: function (nama, surat) {
        return 'Surat ' + surat.nomor + ' milik ' + nama + ' tidak berlaku lagi dan tidak bisa diunduh. '
          + 'Hasil Lulus peserta tetap berlaku.';
      },
      sukses: function (data, nama) { return 'Surat ' + nama + ' dibatalkan: ' + data.nomor_registrasi + '.'; },
      gagal: 'Surat belum dibatalkan. Coba lagi.',
    },
  };

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('kelulusan', function (cfg) {
      return {
        sibuk: false,
        aksi: null,
        id: null,
        tanyaIsi: '',
        alasan: '',
        galat: { isi: '' },

        init: function () {
          var pesan = sessionStorage.getItem(PESAN_SIMPAN);
          if (pesan) {
            sessionStorage.removeItem(PESAN_SIMPAN);
            setTimeout(function () { window.M3.snackbar(pesan); }, 300);
          }
        },

        tanya: function (aksi, id) {
          if (this.sibuk) return;
          this.aksi = aksi;
          this.id = id;
          this.tanyaIsi = AKSI[aksi].tanya(cfg.nama[id] || 'peserta ini', (cfg.surat || {})[id]);
          this.alasan = '';
          if (AKSI[aksi].perluAlasan) this.tandaiAlasan(null);
          window.M3.openDialog(AKSI[aksi].dialog);
        },

        tandaiAlasan: function (pesan) {
          var field = document.querySelector('#' + AKSI[this.aksi].dialog + ' [data-field="alasan"]');
          field.classList.toggle('field-error', !!pesan);
          field.querySelector('[data-support]').textContent = pesan || field.querySelector('[data-default]').dataset.default;
          if (pesan) this.$refs.alasan.setAttribute('aria-invalid', 'true');
          else this.$refs.alasan.removeAttribute('aria-invalid');
        },

        muatUlang: function () { window.location.reload(); },

        kirim: function (e) {
          if (!e.submitter || e.submitter.value !== 'ok' || !this.aksi) return;
          var self = this;
          var a = AKSI[self.aksi];
          var id = self.id;
          var nama = cfg.nama[id] || 'peserta';
          var alasan = self.alasan.trim();
          if (a.perluAlasan && !alasan) {
            e.preventDefault(); // dialog tetap terbuka
            self.tandaiAlasan('Alasan pembatalan wajib diisi.');
            self.$refs.alasan.focus();
            return;
          }
          self.sibuk = true;
          fetch(a.url(id, (cfg.surat || {})[id]), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(a.body(id, alasan)),
          }).then(function (res) {
            return res.json().catch(function () { return null; }).then(function (body) { return { res: res, body: body }; });
          }).then(function (r) {
            var data = r.body && r.body.data;
            var err = r.body && r.body.error;
            if (r.res.ok && data) {
              sessionStorage.setItem(PESAN_SIMPAN, a.sukses(data, nama));
              window.location.reload();
              return;
            }
            self.sibuk = false;
            if (r.res.status === 401) {
              window.location.href = '/staf/masuk?ke=' + encodeURIComponent(window.location.pathname + window.location.search);
              return;
            }
            if (r.res.status === 409 || r.res.status === 422) {
              self.galat = { isi: err ? err.message : 'Data peserta berubah.' };
              setTimeout(function () { window.M3.openDialog('dlg-galat'); }, 250);
              return;
            }
            window.M3.snackbar(err ? err.message : a.gagal);
          }).catch(function () {
            self.sibuk = false;
            window.M3.snackbar('Tidak bisa menghubungi server. ' + a.gagal);
          });
        },
      };
    });
  });
})();
