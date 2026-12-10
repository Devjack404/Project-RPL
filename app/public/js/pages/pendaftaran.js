/* Formulir pendaftaran: pemeriksaan di HP sebagai bantuan cepat, lalu kirim ke POST /api/v1/pendaftaran.
   Server tetap memeriksa ulang semua aturan (REQ-D03, REQ-D04) dan memakai tanggal server.
   Pesan galat tidak pernah memuat NIK. */
(function () {
  'use strict';

  var PESAN = {
    wajib: 'Wajib diisi.',
    nikAngka: 'NIK hanya berisi angka.',
    nikPanjang: function (n) { return 'NIK harus 16 angka. Yang terisi baru ' + n + ' angka.'; },
    nikPanjangLebih: 'NIK harus 16 angka.',
    nikPola: 'NIK tidak valid. Periksa lagi KTP/KK.',
    nikTanggal: 'Bagian tanggal atau bulan lahir di NIK tidak valid. Periksa lagi KTP/KK.',
    nikCocok: 'Tanggal lahir di NIK tidak cocok dengan tanggal lahir atau jenis kelamin yang diisi. Periksa lagi KTP/KK.',
    wilayah: 'Kode wilayah di NIK berbeda dari desa ini. Tetap bisa mendaftar; Selektor akan memeriksa domisili.',
    usia: 'Pendaftar wajib berusia 18 hingga 29 tahun.',
    wa: 'Nomor WhatsApp tidak valid. Contoh: 081234567890.',
    pin: 'PIN harus 6 angka.',
    pinLemah: 'PIN terlalu mudah ditebak. Hindari angka sama atau berurutan.',
    persetujuan: 'Centang persetujuan data untuk melanjutkan.',
  };

  // Nama isian di API → nama isian di formulir.
  var ISIAN = {
    kelas_id: 'kelas', nama: 'nama', nik: 'nik', tanggal_lahir: 'tanggal_lahir', jenis_kelamin: 'jk',
    dusun_rw: 'dusun', no_wa: 'wa', pin: 'pin', persetujuan_data: 'persetujuan',
  };
  // Galat yang tampil sebagai pita di atas formulir, bukan di satu isian.
  var JUDUL_PITA = {
    ERR_DUPLICATE_REGISTRATION: 'Sudah terdaftar di kelas ini',
    ERR_CLASS_NOT_OPEN: 'Pendaftaran kelas ditutup',
    ERR_TOO_MANY_REQUESTS: 'Terlalu banyak pengajuan',
    ERR_PIN_MISMATCH: 'NIK sudah punya kode peserta',
  };

  // REQ-D04 a–e. Mengembalikan pesan galat atau null.
  function cekNik(nik, tgl, jk) {
    if (!nik) return PESAN.wajib;
    if (!/^\d+$/.test(nik)) return PESAN.nikAngka;
    if (nik.length < 16) return PESAN.nikPanjang(nik.length);
    if (nik.length > 16) return PESAN.nikPanjangLebih;
    if (/^(\d)\1{15}$/.test(nik) || nik.slice(12) === '0000') return PESAN.nikPola;
    var dd = Number(nik.slice(6, 8));
    var mm = Number(nik.slice(8, 10));
    var ddOk = (dd >= 1 && dd <= 31) || (dd >= 41 && dd <= 71);
    if (!ddOk || mm < 1 || mm > 12) return PESAN.nikTanggal;
    if (tgl && jk) {
      var p = tgl.split('-'); // yyyy-mm-dd
      var hari = Number(p[2]) + (jk === 'P' ? 40 : 0);
      var harap = String(hari).padStart(2, '0') + p[1] + p[0].slice(2);
      if (nik.slice(6, 12) !== harap) return PESAN.nikCocok;
    }
    return null;
  }

  // REQ-D03: usia tahun penuh 18–29 (tepat 30 ditolak).
  function usia(tgl, hariIni) {
    var lahir = new Date(tgl + 'T00:00:00');
    var u = hariIni.getFullYear() - lahir.getFullYear();
    var m = hariIni.getMonth() - lahir.getMonth();
    if (m < 0 || (m === 0 && hariIni.getDate() < lahir.getDate())) u -= 1;
    return u;
  }

  function setState(form, name, error, warn) {
    var wrap = form.querySelector('[data-field="' + name + '"]');
    if (!wrap) return;
    var support = wrap.querySelector('[data-support]');
    var control = wrap.querySelector('input, select, textarea');
    wrap.classList.toggle('field-error', !!error);
    wrap.classList.toggle('field-warn', !error && !!warn);
    if (control) {
      if (error) control.setAttribute('aria-invalid', 'true');
      else control.removeAttribute('aria-invalid');
    }
    if (support) {
      var def = support.parentElement.getAttribute('data-default') || '';
      support.textContent = error || warn || def;
    }
  }

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('pendaftaran', function (cfg) {
      return {
        kelasId: '',
        mengirim: false,
        galat: null,
        get kelas() {
          var id = Number(this.kelasId);
          return cfg.kelas.find(function (k) { return k.id === id; }) || cfg.kelas[0];
        },
        init: function () { this.kelasId = this.$root.elements.kelas.value; },
        nilai: function (name) {
          var el = this.$root.elements[name];
          if (!el) return '';
          if (el.type === 'checkbox') return el.checked;
          return (el.value || '').trim();
        },
        // Menghasilkan { error, warn } untuk satu isian.
        aturan: function (name) {
          var v = this.nilai(name);
          switch (name) {
            case 'kelas': case 'nama': case 'dusun': case 'jk':
              return { error: v ? null : PESAN.wajib };
            case 'nik': {
              var err = cekNik(v, this.nilai('tanggal_lahir'), this.nilai('jk'));
              var warn = !err && v.slice(0, 6) !== cfg.kodeKecamatan ? PESAN.wilayah : null;
              return { error: err, warn: warn };
            }
            case 'tanggal_lahir': {
              if (!v) return { error: PESAN.wajib };
              var u = usia(v, new Date());
              return { error: u < 18 || u >= 30 ? PESAN.usia : null };
            }
            case 'wa':
              return { error: !v ? PESAN.wajib : (/^(\+62|62|0)8\d{7,11}$/.test(v.replace(/[\s-]/g, '')) ? null : PESAN.wa) };
            case 'pin':
              if (!/^\d{6}$/.test(v)) return { error: PESAN.pin };
              if (/^(\d)\1{5}$/.test(v) || '0123456789'.indexOf(v) >= 0 || '9876543210'.indexOf(v) >= 0) return { error: PESAN.pinLemah };
              return { error: null };
            case 'persetujuan':
              return { error: v ? null : PESAN.persetujuan };
            default:
              return { error: null };
          }
        },
        cekSatu: function (target) {
          var name = target.name;
          if (!name) return;
          var r = this.aturan(name);
          setState(this.$root, name, r.error, r.warn);
          // NIK bergantung pada tanggal lahir & jenis kelamin.
          if ((name === 'tanggal_lahir' || name === 'jk') && this.nilai('nik')) {
            var n = this.aturan('nik');
            setState(this.$root, 'nik', n.error, n.warn);
          }
        },
        kirim: function () {
          var self = this;
          var urutan = ['kelas', 'nama', 'nik', 'tanggal_lahir', 'jk', 'dusun', 'wa', 'pin', 'persetujuan'];
          var pertama = null;
          urutan.forEach(function (name) {
            var r = self.aturan(name);
            setState(self.$root, name, r.error, r.warn);
            if (r.error && !pertama) pertama = name;
          });
          if (pertama) {
            var el = self.$root.elements[pertama];
            (el.length && !el.tagName ? el[0] : el).focus();
            window.M3.snackbar('Ada isian yang perlu diperbaiki.');
            return;
          }
          self.galat = null;
          self.mengirim = true;
          var jk = self.$root.querySelector('input[name="jk"]:checked');
          var data = {
            kelas_id: Number(self.nilai('kelas')),
            nama: self.nilai('nama'),
            nik: self.nilai('nik'),
            tanggal_lahir: self.nilai('tanggal_lahir'),
            jenis_kelamin: jk ? jk.value : '',
            dusun_rw: self.nilai('dusun'),
            no_wa: self.nilai('wa'),
            pin: self.nilai('pin'),
            persetujuan_data: self.nilai('persetujuan') === true,
          };
          fetch('/api/v1/pendaftaran', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(data),
          }).then(function (res) {
            return res.json().catch(function () { return null; }).then(function (body) { return { res: res, body: body }; });
          }).then(function (r) {
            if (r.res.status === 201) {
              window.location.href = '/pendaftaran/terkirim';
              return;
            }
            self.mengirim = false;
            self.tampilkanGalat(r.body && r.body.error);
          }).catch(function () {
            self.mengirim = false;
            self.tampilkanGalat(null);
          });
        },
        // Galat server: tampilkan di isian yang bersangkutan, atau di pita atas formulir.
        tampilkanGalat: function (err) {
          var self = this;
          if (!err) {
            self.galat = { judul: 'Belum terkirim', teks: 'Tidak bisa menghubungi server. Periksa sinyal lalu coba lagi.' };
          } else if (JUDUL_PITA[err.code]) {
            self.galat = { judul: JUDUL_PITA[err.code], teks: err.message };
          } else if (err.field && ISIAN[err.field]) {
            var nama = ISIAN[err.field];
            setState(self.$root, nama, err.message, null);
            var el = self.$root.elements[nama];
            if (el) (el.length && !el.tagName ? el[0] : el).focus();
            window.M3.snackbar('Ada isian yang perlu diperbaiki.');
            return;
          } else {
            self.galat = { judul: 'Belum terkirim', teks: err.message || 'Terjadi kesalahan. Coba lagi.' };
          }
          self.$nextTick(function () {
            self.$refs.galat.scrollIntoView({ behavior: 'smooth', block: 'center' });
            self.$refs.galat.focus({ preventScroll: true });
          });
        },
      };
    });
  });
})();
