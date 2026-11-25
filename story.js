/* Arrival stage: intro class + scroll-driven camera progress (--p).
   Also: chapter rail tracking, and a small pointer drift on the corridor. */
(function () {
  var doc = document.documentElement;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* -------------------------------------------------------- mobile nav */
  var navToggle = document.getElementById('navToggle');
  var nav = document.getElementById('siteNav');
  var closeNav = function () {
    document.body.classList.remove('nav-open');
    if (navToggle) navToggle.setAttribute('aria-expanded', 'false');
  };

  if (navToggle && nav) {
    navToggle.addEventListener('click', function () {
      var open = document.body.classList.toggle('nav-open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    });
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) closeNav();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeNav();
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 900) closeNav();
    });
  }

  /* ------------------------------------------------------- chapter rail */
  var rail = document.querySelector('.chapter-rail');
  if (rail) {
    var links = Array.prototype.slice.call(rail.querySelectorAll('a[href^="#"]'));

    var syncRail = function () {
      var mid = window.innerHeight * 0.42;
      var active = null;
      links.forEach(function (a) {
        var target = document.querySelector(a.getAttribute('href'));
        if (target && target.getBoundingClientRect().top <= mid) active = a;
      });
      links.forEach(function (a) {
        a.classList.toggle('is-active', a === active);
      });
    };

    window.addEventListener('scroll', syncRail, { passive: true });
    window.addEventListener('resize', syncRail);
    syncRail();
  }

  /* --------------------------------------------------------- arrival stage */
  var stage = document.querySelector('[data-arrival]');
  if (!stage) return;

  var section = stage.closest('.arrival');
  var header = document.querySelector('.qg-header');

  /* Intro: two frames so the start pose is painted before it animates. */
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      doc.classList.add('arrival-in');
    });
  });

  /* Pointer drift: the corridor shifts a few pixels toward the cursor. */
  var layer = stage.querySelector('.scene-layer');
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (layer && fine && !reduced) {
    stage.addEventListener('mousemove', function (e) {
      var r = stage.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5;
      var y = (e.clientY - r.top) / r.height - 0.5;
      layer.style.transform =
        'translate3d(' + (x * -16).toFixed(2) + 'px,' + (y * -11).toFixed(2) + 'px,0)';
    });
    stage.addEventListener('mouseleave', function () {
      layer.style.transform = '';
    });
  }

  if (reduced || !section) {
    stage.style.setProperty('--p', '0');
    return;
  }

  var target = 0;
  var current = 0;
  var running = false;

  function read() {
    var rect = section.getBoundingClientRect();
    var span = section.offsetHeight - window.innerHeight;
    var p = span > 0 ? -rect.top / span : 0;
    target = p < 0 ? 0 : p > 1 ? 1 : p;
  }

  function frame() {
    current += (target - current) * 0.16;
    if (Math.abs(target - current) < 0.0015) current = target;
    stage.style.setProperty('--p', current.toFixed(4));
    if (current === target) {
      running = false;
      return;
    }
    requestAnimationFrame(frame);
  }

  function onScroll() {
    read();
    if (!running) {
      running = true;
      requestAnimationFrame(frame);
    }
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  function hdr() { if (header) section.style.setProperty('--hdr', header.offsetHeight + 'px'); }
  window.addEventListener('resize', onScroll);
  window.addEventListener('resize', hdr);
  hdr();
  read();
  current = target;
  stage.style.setProperty('--p', current.toFixed(4));
})();
