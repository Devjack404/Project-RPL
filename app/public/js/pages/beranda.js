/* Beranda: riak sentuh pada tombol dan "Cara ikut" yang muncul berurutan saat digulir sampai ke sana.
   Hanya penghias: tanpa JavaScript (atau dengan gerak dikurangi) halaman tetap lengkap dan bisa dipakai. */
(function () {
  'use strict';
  if (!Element.prototype.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var lembut = 'cubic-bezier(0.2, 0, 0, 1)';

  document.addEventListener('pointerdown', function (e) {
    var tombol = e.target.closest('.beranda .btn, .beranda-bar .btn, .kelas-hal .btn');
    if (!tombol) return;
    var r = tombol.getBoundingClientRect();
    var s = Math.max(r.width, r.height) * 2;
    var riak = document.createElement('span');
    riak.className = 'riak';
    riak.style.width = riak.style.height = s + 'px';
    riak.style.left = (e.clientX - r.left - s / 2) + 'px';
    riak.style.top = (e.clientY - r.top - s / 2) + 'px';
    tombol.appendChild(riak);
    riak.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)', opacity: 0 }], { duration: 450, easing: lembut })
      .onfinish = function () { riak.remove(); };
  });

  var daftar = document.querySelector('.beranda-langkah');
  if (!daftar || !('IntersectionObserver' in window)) return;
  var lihat = new IntersectionObserver(function (entri) {
    if (!entri.some(function (x) { return x.isIntersecting; })) return;
    lihat.disconnect();
    Array.prototype.forEach.call(daftar.children, function (li, n) {
      li.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }],
        { duration: 400, delay: n * 70, easing: 'cubic-bezier(0.05, 0.7, 0.1, 1)', fill: 'backwards' });
    });
  }, { threshold: 0.2 });
  lihat.observe(daftar);
})();
