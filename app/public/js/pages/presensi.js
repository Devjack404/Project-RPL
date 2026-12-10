/* Presensi instruktur (prototipe). Meniru alur P-2: isi → simpan di HP bila tanpa sinyal →
   kirim satu paket saat sinyal kembali atau Sinkronkan ditekan (aman ditekan berulang).
   Versi akhir: antrean disimpan di IndexedDB dengan sync_key; di sini cukup di memori. */
(function () {
  'use strict';

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('presensi', function (cfg) {
      var isian = {};
      cfg.peserta.forEach(function (id) { isian[id] = null; });

      return {
        sesi: cfg.sesi,
        isian: isian,
        tersimpan: {},          // nilai terakhir yang sudah disimpan (di HP atau server)
        lokal: {},              // id peserta yang tersimpan di HP & belum terkirim
        tertahan: 0,
        menyinkron: false,
        simulasiOffline: cfg.offline,
        sinyalBrowser: navigator.onLine,

        init: function () {
          var self = this;
          window.addEventListener('online', function () { self.sinyalBrowser = true; });
          window.addEventListener('offline', function () { self.sinyalBrowser = false; });
          if (cfg.offline) {
            // Contoh: 5 presensi sudah tersimpan di HP sebelum sinyal hilang.
            cfg.peserta.slice(0, 5).forEach(function (id, i) {
              var v = i === 3 ? 'IZIN' : 'HADIR';
              self.isian[id] = v; self.tersimpan[id] = v; self.lokal[id] = true;
            });
            self.tertahan = 5;
          }
          // Sinyal kembali → kirim otomatis.
          this.$watch('online', function (on) { if (on && self.tertahan > 0) self.sinkronkan(); });
        },

        get online() { return this.sinyalBrowser && !this.simulasiOffline; },

        get pesanPita() {
          if (!this.online) {
            return this.tertahan > 0
              ? this.tertahan + ' presensi tersimpan di HP dan belum terkirim. Data aman.'
              : 'Presensi tetap bisa diisi dan disimpan di HP.';
          }
          return this.tertahan + ' presensi belum terkirim.';
        },

        hitung: function (code) {
          var self = this;
          return Object.keys(this.isian).filter(function (id) { return self.isian[id] === code; }).length;
        },

        semuaHadir: function () {
          var self = this;
          var diubah = Object.keys(this.isian).filter(function (id) { return !self.isian[id]; });
          if (!diubah.length) { window.M3.snackbar('Semua peserta sudah diisi.'); return; }
          diubah.forEach(function (id) { self.isian[id] = 'HADIR'; });
          window.M3.snackbar(diubah.length + ' peserta ditandai hadir. Belum disimpan.', {
            action: { label: 'Urungkan', onClick: function () { diubah.forEach(function (id) { self.isian[id] = null; }); } },
          });
        },

        simpan: function () {
          var self = this;
          var berubah = Object.keys(this.isian).filter(function (id) {
            return self.isian[id] && self.isian[id] !== self.tersimpan[id];
          });
          var kosong = this.hitung(null);
          if (!berubah.length) {
            window.M3.snackbar(kosong ? kosong + ' peserta belum diisi.' : 'Tidak ada perubahan untuk disimpan.');
            return;
          }
          berubah.forEach(function (id) {
            self.tersimpan[id] = self.isian[id];
            if (!self.lokal[id]) { self.lokal[id] = true; self.tertahan += 1; }
          });
          var sisa = kosong ? ' ' + kosong + ' peserta belum diisi.' : '';
          if (!this.online) {
            window.M3.snackbar(berubah.length + ' presensi disimpan di HP. Terkirim otomatis saat ada sinyal.' + sisa);
            return;
          }
          this.sinkronkan(sisa);
        },

        // Kirim satu paket. Aman ditekan berulang: server melewati sync_key yang sudah ada.
        sinkronkan: function (tambahan) {
          var self = this;
          if (this.menyinkron) return;
          if (!this.online) { window.M3.snackbar('Masih tanpa sinyal. Data tetap aman di HP.'); return; }
          if (!this.tertahan) { window.M3.snackbar('Semua presensi sudah terkirim.'); return; }
          this.menyinkron = true;
          setTimeout(function () {
            var n = self.tertahan;
            self.tertahan = 0;
            self.lokal = {};
            self.menyinkron = false;
            window.M3.snackbar(n + ' presensi terkirim ke server.' + (tambahan || ''));
          }, 900);
        },
      };
    });
  });
})();
