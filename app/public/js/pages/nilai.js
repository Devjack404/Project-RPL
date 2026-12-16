/* Nilai uji praktik (REQ-F04): nilai yang berubah dikirim satu per satu ke PUT /api/v1/evaluasi/{id}/nilai (G2 Gambar 6.3).
   Pemeriksaan di sini hanya membantu; aturan sebenarnya di server (lib/kelulusan.js).
   Status yang tampil memakai label dari server, bukan kode. */
(function () {
  'use strict';

  var POLA = /^\d{1,3}(?:[.,]\d{1,2})?$/;
  var PESAN_FORMAT = 'Nilai berupa angka 0 sampai 100, paling banyak dua angka di belakang koma. Contoh: 82,50.';
  var PESAN_SIMPAN = 'dm.pesan';

  /** Bentuk sama untuk dibandingkan: "75" dan "75,00" dianggap sama. */
  function normal(teks) {
    var t = String(teks || '').trim().replace(',', '.');
    if (!POLA.test(t)) return t;
    var bagian = t.split('.');
    return String(Number(bagian[0])) + '.' + (bagian[1] || '').padEnd(2, '0');
  }

  function periksa(teks) {
    var t = String(teks || '').trim();
    if (!t) return 'Isi nilai terlebih dahulu.';
    if (!POLA.test(t)) return PESAN_FORMAT;
    if (Number(t.replace(',', '.')) > 100) return 'Nilai harus di antara 0 dan 100.';
    return '';
  }

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('nilai', function (cfg) {
      return {
        baris: cfg.baris.map(function (b) { return Object.assign({ galat: '' }, b); }),
        sibuk: false,

        init: function () {
          var pesan = sessionStorage.getItem(PESAN_SIMPAN);
          if (pesan) {
            sessionStorage.removeItem(PESAN_SIMPAN);
            setTimeout(function () { window.M3.snackbar(pesan); }, 300);
          }
        },

        ubah: function (b) {
          if (!cfg.bisaIsi || b.kunci) return false;
          return normal(b.nilai) !== normal(b.asli) && !(String(b.nilai).trim() === '' && b.asli === '');
        },

        jumlahUbah: function () {
          var self = this;
          return this.baris.filter(function (b) { return self.ubah(b); }).length;
        },

        simpan: async function () {
          if (this.sibuk) return;
          var self = this;
          var antre = this.baris.filter(function (b) { return self.ubah(b); });
          if (!antre.length) return;
          var salah = null;
          antre.forEach(function (b) {
            b.galat = periksa(b.nilai);
            if (b.galat && !salah) salah = b;
          });
          if (salah) {
            document.getElementById('nilai-' + salah.id).focus();
            return;
          }

          this.sibuk = true;
          var berhasil = 0;
          for (var i = 0; i < antre.length; i += 1) {
            var b = antre[i];
            var r;
            try {
              var res = await fetch('/api/v1/evaluasi/' + encodeURIComponent(b.id) + '/nilai', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ nilai_praktik: String(b.nilai).trim() }),
              });
              r = { res: res, body: await res.json().catch(function () { return null; }) };
            } catch (e) {
              this.sibuk = false;
              window.M3.snackbar('Tidak bisa menghubungi server. ' + (berhasil ? berhasil + ' nilai tersimpan, sisanya belum.' : 'Nilai belum tersimpan.'));
              return;
            }
            var data = r.body && r.body.data;
            var err = r.body && r.body.error;
            if (r.res.ok && data) {
              b.asli = data.nilai_praktik.replace('.', ',');
              b.nilai = b.asli;
              b.tampil = data.tampil;
              berhasil += 1;
              continue;
            }
            this.sibuk = false;
            if (r.res.status === 401) {
              window.location.href = '/staf/masuk?ke=' + encodeURIComponent(window.location.pathname + window.location.search);
              return;
            }
            if (r.res.status === 409) {
              // Hasil baru saja disahkan atau keadaan kelas berubah: muat ulang agar tampilan sesuai server.
              sessionStorage.setItem(PESAN_SIMPAN, err ? err.message : 'Data kelas berubah.');
              window.location.reload();
              return;
            }
            b.galat = err ? err.message : 'Nilai belum tersimpan. Coba lagi.';
            document.getElementById('nilai-' + b.id).focus();
            if (berhasil) window.M3.snackbar(berhasil + ' nilai tersimpan.');
            return;
          }
          this.sibuk = false;
          window.M3.snackbar(berhasil === 1 ? 'Nilai tersimpan.' : berhasil + ' nilai tersimpan.');
        },
      };
    });
  });
})();
