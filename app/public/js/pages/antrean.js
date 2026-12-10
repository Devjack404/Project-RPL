/* Antrean seleksi (prototipe). Keputusan final: tidak ada tombol Urungkan (REQ-F02).
   Contoh galat dari server: 409 ERR_QUOTA_FULL dan 409 ERR_ALREADY_DECIDED (REQ-D01). */
(function () {
  'use strict';

  var GALAT = {
    'kuota-409': {
      judul: 'Kuota baru saja penuh',
      isi: 'Selektor lain baru saja menyetujui pendaftar terakhir, jadi kuota sudah terisi semua. Pendaftar ini tidak bisa disetujui dan sisa antrean ditolak otomatis oleh sistem.',
    },
    'sudah-diputuskan': {
      judul: 'Sudah diputuskan',
      isi: 'Pendaftaran ini sudah diputuskan oleh Selektor lain. Keputusan tidak bisa diubah. Antrean akan dimuat ulang.',
    },
  };

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('antrean', function (cfg) {
      return {
        kuota: cfg.kuota,
        terisi: cfg.terisi,
        jumlah: cfg.jumlah,
        target: { id: null, nama: '' },
        alasan: '',
        galat: { judul: '', isi: '' },

        buka: function (id, aksi) {
          this.target = { id: id, nama: cfg.nama[id] };
          this.alasan = '';
          var field = document.querySelector('#dlg-tolak [data-field="alasan"]');
          if (field) { field.classList.remove('field-error'); field.querySelector('[data-support]').textContent = 'Wajib diisi, maksimal 255 karakter.'; }
          window.M3.openDialog(aksi === 'tolak' ? 'dlg-tolak' : 'dlg-setujui');
        },

        pakaiAlasan: function (teks) {
          this.alasan = teks;
          this.$refs.alasan.focus();
        },

        // Galat simulasi dari server (pemilih keadaan contoh).
        cekGalat: function () {
          var g = GALAT[cfg.contoh];
          if (!g) return false;
          var self = this;
          setTimeout(function () { self.galat = g; window.M3.openDialog('dlg-galat'); }, 250);
          return true;
        },

        tolak: function (e) {
          if (!e.submitter || e.submitter.value !== 'ok') return; // Batal
          if (!this.alasan.trim()) {
            e.preventDefault();
            var field = e.target.querySelector('[data-field="alasan"]');
            field.classList.add('field-error');
            field.querySelector('[data-support]').textContent = 'Alasan penolakan wajib diisi.';
            this.$refs.alasan.setAttribute('aria-invalid', 'true');
            this.$refs.alasan.focus();
            return;
          }
          if (this.cekGalat()) return;
          this.selesai('Pendaftaran ' + this.target.nama + ' ditolak.');
        },

        setujui: function (e) {
          if (!e.submitter || e.submitter.value !== 'ok') return;
          if (this.cekGalat()) return;
          this.terisi += 1;
          this.selesai(this.target.nama + ' disetujui.');
        },

        // Kartu keluar dengan animasi (emphasized accelerate), lalu dihapus dari daftar.
        selesai: function (pesan) {
          var self = this;
          var el = document.getElementById('a-' + this.target.id);
          this.jumlah -= 1;
          window.M3.snackbar(pesan);
          if (!el) return;
          var h = el.offsetHeight;
          window.M3.animate(el, [
            { opacity: 1, transform: 'none', height: h + 'px', marginBottom: '0px' },
            { opacity: 0, transform: 'translateX(32px)', height: '0px', marginBottom: '-12px', paddingTop: 0, paddingBottom: 0 },
          ], { duration: window.M3.duration.medium2, easing: window.M3.easing.emphasizedAccel }).then(function () {
            el.remove();
            self.nomorUlang();
          });
        },

        nomorUlang: function () {
          document.querySelectorAll('[id^="a-"] [aria-label^="Urutan"]').forEach(function (b, i) {
            b.textContent = i + 1;
            b.setAttribute('aria-label', 'Urutan ' + (i + 1));
          });
        },
      };
    });
  });
})();
