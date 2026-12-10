/* DayaMuda · helper M3 tanpa dependensi: motion (Web Animations API), dialog, snackbar,
   dan top app bar yang berubah warna saat digulir. Menghormati prefers-reduced-motion. */
(function () {
  'use strict';

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Token motion M3 (sama dengan tailwind.config.js).
  var easing = {
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    standardDecel: 'cubic-bezier(0, 0, 0, 1)',
    standardAccel: 'cubic-bezier(0.3, 0, 1, 1)',
    emphasizedDecel: 'cubic-bezier(0.05, 0.7, 0.1, 1)',
    emphasizedAccel: 'cubic-bezier(0.3, 0, 0.8, 0.15)',
  };
  var duration = { short2: 100, short4: 200, medium2: 300, medium4: 400, long2: 500 };

  /** Jalankan animasi; selesai seketika bila pengguna meminta gerak dikurangi. */
  function animate(el, keyframes, opts) {
    if (!el || !el.animate || reduce.matches) return Promise.resolve();
    var anim = el.animate(keyframes, Object.assign({ fill: 'none' }, opts));
    return anim.finished.catch(function () {});
  }

  // ---------- Dialog ----------
  function openDialog(dlg) {
    if (typeof dlg === 'string') dlg = document.getElementById(dlg);
    if (!dlg || dlg.open) return;
    dlg.showModal();
    animate(dlg, [
      { opacity: 0, transform: 'translateY(-24px) scale(0.96)' },
      { opacity: 1, transform: 'none' },
    ], { duration: duration.medium4, easing: easing.emphasizedDecel });
  }

  function closeDialog(dlg, value) {
    if (typeof dlg === 'string') dlg = document.getElementById(dlg);
    if (!dlg || !dlg.open) return Promise.resolve();
    return animate(dlg, [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(-12px) scale(0.98)' },
    ], { duration: duration.short4, easing: easing.emphasizedAccel }).then(function () {
      dlg.close(value);
    });
  }

  // Tutup dialog dengan animasi untuk tombol <form method="dialog"> & tombol Esc.
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (form.method !== 'dialog') return;
    var dlg = form.closest('dialog');
    if (!dlg || e.defaultPrevented) return;
    e.preventDefault();
    closeDialog(dlg, e.submitter ? e.submitter.value : '');
  });
  document.addEventListener('cancel', function (e) {
    if (e.target.tagName !== 'DIALOG') return;
    e.preventDefault();
    closeDialog(e.target, 'batal');
  }, true);
  // Klik di scrim menutup dialog.
  document.addEventListener('click', function (e) {
    if (e.target.tagName === 'DIALOG' && e.target.open) {
      var r = e.target.getBoundingClientRect();
      var inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) closeDialog(e.target, 'batal');
    }
  });

  // ---------- Snackbar (satu per satu, 4 detik) ----------
  var queue = [];
  var showing = false;

  function snackbar(message, opts) {
    queue.push({ message: message, opts: opts || {} });
    if (!showing) nextSnackbar();
  }

  function nextSnackbar() {
    var item = queue.shift();
    var host = document.getElementById('snackbar-host');
    if (!item || !host) { showing = false; return; }
    showing = true;
    var bar = document.createElement('div');
    bar.className = 'snackbar';
    var text = document.createElement('span');
    text.className = 'flex-1 py-2';
    text.textContent = item.message;
    bar.appendChild(text);
    if (item.opts.action) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-text';
      btn.textContent = item.opts.action.label;
      btn.addEventListener('click', function () { item.opts.action.onClick(); dismiss(); });
      bar.appendChild(btn);
    }
    host.appendChild(bar);
    animate(bar, [
      { opacity: 0, transform: 'translateY(16px)' },
      { opacity: 1, transform: 'none' },
    ], { duration: duration.medium2, easing: easing.emphasizedDecel });

    var timer = setTimeout(dismiss, item.opts.duration || 4000);
    function dismiss() {
      clearTimeout(timer);
      animate(bar, [{ opacity: 1 }, { opacity: 0 }], { duration: duration.short4, easing: easing.standardAccel })
        .then(function () { bar.remove(); nextSnackbar(); });
    }
  }

  // ---------- Top app bar: warna surface-container saat konten digulir ----------
  function watchTopAppBar() {
    var bar = document.querySelector('[data-top-app-bar]');
    if (!bar) return;
    var update = function () { bar.dataset.scrolled = String(window.scrollY > 4); };
    window.addEventListener('scroll', update, { passive: true });
    update();
  }
  document.addEventListener('DOMContentLoaded', watchTopAppBar);

  window.M3 = {
    easing: easing, duration: duration, animate: animate,
    openDialog: openDialog, closeDialog: closeDialog, snackbar: snackbar,
    reducedMotion: function () { return reduce.matches; },
  };
})();
