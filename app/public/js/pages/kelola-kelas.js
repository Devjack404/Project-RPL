/* Kelola kelas dan jadwal (REQ-F11). Formulir dikirim JSON ke POST /api/v1/kelas (kelas baru, DRAF) atau
   PUT /api/v1/kelas/{id}. Tombol status memanggil POST /api/v1/kelas/{id}/buka|mulai|selesaikan setelah dialog konfirmasi.
   Semua aturan diperiksa server; galat per kolom ditandai di formulir. */
(function () {
  'use strict';

  var PESAN_SIMPAN = 'dm.pesan';
  var KOLOM_SESI = ['tanggal', 'jam_mulai', 'jam_selesai', 'durasi_jp', 'topik'];
  var KOLOM_KELAS = ['nama_kelas', 'jenis_keterampilan', 'deskripsi', 'tanggal_mulai', 'tanggal_selesai', 'kuota_maks', 'instruktur_id'];
  var PESAN_OPERASI = {
    buka: 'Pendaftaran kelas dibuka.',
    mulai: 'Kelas dimulai.',
    selesaikan: 'Kelas ditandai selesai.',
  };

  function setState(form, name, error) {
    var wrap = form.querySelector('[data-field="' + name + '"]');
    if (!wrap) return false;
    var support = wrap.querySelector('[data-support]');
    var control = wrap.querySelector('input, select, textarea');
    wrap.classList.toggle('field-error', !!error);
    if (control) {
      if (error) control.setAttribute('aria-invalid', 'true');
      else control.removeAttribute('aria-invalid');
    }
    if (support) {
      var def = wrap.getAttribute('data-field') === 'sesi'
        ? (support.getAttribute('data-awal') || support.textContent)
        : (support.parentElement.getAttribute('data-default') || '');
      if (wrap.getAttribute('data-field') === 'sesi' && !support.hasAttribute('data-awal')) support.setAttribute('data-awal', support.textContent);
      support.textContent = error || def;
    }
    wrap.classList.toggle('text-error', wrap.getAttribute('data-field') === 'sesi' && !!error);
    return true;
  }

  function nilai(form, name) {
    var el = form.elements.namedItem(name);
    return el ? String(el.value).trim() : '';
  }

  /** Isi formulir → badan JSON. Baris sesi yang kosong semua tidak dikirim. */
  function kumpulkan(form) {
    var body = {};
    KOLOM_KELAS.forEach(function (k) { body[k] = nilai(form, k); });
    body.sesi = [];
    for (var n = 1; n <= 10; n += 1) {
      var s = { nomor_sesi: n };
      var ada = false;
      KOLOM_SESI.forEach(function (k) { s[k] = nilai(form, 'sesi.' + n + '.' + k); if (s[k]) ada = true; });
      if (ada) body.sesi.push(s);
    }
    return body;
  }

  function kirim(url, method, body) {
    return fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (b) { return { res: res, body: b }; });
    });
  }

  function keMasuk() {
    window.location.href = '/masuk?ke=' + encodeURIComponent(window.location.pathname + window.location.search);
  }

  document.addEventListener('alpine:init', function () {
    window.Alpine.data('kelolaKelas', function (cfg) {
      return {
        sibuk: false,

        init: function () {
          var pesan = sessionStorage.getItem(PESAN_SIMPAN);
          if (pesan) {
            sessionStorage.removeItem(PESAN_SIMPAN);
            setTimeout(function () { window.M3.snackbar(pesan); }, 300);
          }
        },

        simpan: function (e) {
          var form = e.target;
          var self = this;
          if (self.sibuk) return;
          form.querySelectorAll('[data-field]').forEach(function (w) { setState(form, w.getAttribute('data-field'), ''); });
          self.sibuk = true;
          var baru = !cfg.id;
          kirim(baru ? '/api/v1/kelas' : '/api/v1/kelas/' + encodeURIComponent(cfg.id), baru ? 'POST' : 'PUT', kumpulkan(form))
            .then(function (r) {
              var data = r.body && r.body.data;
              var err = r.body && r.body.error;
              if (r.res.ok && data) {
                sessionStorage.setItem(PESAN_SIMPAN, baru ? 'Kelas disimpan sebagai draf.'
                  : (data.perubahan ? 'Perubahan disimpan (' + data.perubahan + ' catatan audit).' : 'Tidak ada yang berubah.'));
                window.location.href = '/pengurus/kelas/' + data.kelas_id;
                return;
              }
              self.sibuk = false;
              if (r.res.status === 401) { keMasuk(); return; }
              var pertama = null;
              if (err && err.fields) {
                Object.keys(err.fields).forEach(function (k) {
                  if (setState(form, k, err.fields[k]) && !pertama) pertama = k;
                });
              } else if (err && err.field) {
                if (setState(form, err.field, err.message)) pertama = err.field;
              }
              if (pertama) {
                var el = form.elements.namedItem(pertama) || form.querySelector('[data-field="' + pertama + '"]');
                if (el && el.focus) el.focus();
                if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
              }
              window.M3.snackbar(err ? err.message : 'Data belum tersimpan. Coba lagi.');
            })
            .catch(function () {
              self.sibuk = false;
              window.M3.snackbar('Tidak bisa menghubungi server. Data belum tersimpan.');
            });
        },

        tanya: function () {
          if (!this.sibuk) window.M3.openDialog('dlg-operasi');
        },

        jalankan: function (e, operasi) {
          if (!e.submitter || e.submitter.value !== 'ok') return;
          var self = this;
          self.sibuk = true;
          kirim('/api/v1/kelas/' + encodeURIComponent(cfg.id) + '/' + operasi, 'POST', {})
            .then(function (r) {
              var data = r.body && r.body.data;
              var err = r.body && r.body.error;
              if (r.res.ok && data) {
                var pesan = PESAN_OPERASI[operasi];
                if (data.ditolak_otomatis) pesan += ' ' + data.ditolak_otomatis + ' pendaftar yang menunggu ditolak otomatis.';
                sessionStorage.setItem(PESAN_SIMPAN, pesan);
                window.location.reload();
                return;
              }
              self.sibuk = false;
              if (r.res.status === 401) { keMasuk(); return; }
              window.M3.snackbar(err ? err.message : 'Status kelas belum berubah. Coba lagi.');
            })
            .catch(function () {
              self.sibuk = false;
              window.M3.snackbar('Tidak bisa menghubungi server. Status kelas belum berubah.');
            });
        },
      };
    });
  });
})();
