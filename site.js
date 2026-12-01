/* D&K Electric: shared behaviour for every page.
   No libraries, no scroll listeners: IntersectionObserver and pointer events only.
   Everything here is an extra. With JavaScript off the site still reads and works. */
(function () {
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // --- Nav: solid background once the page has moved ---
  var nav = document.querySelector('.nav');
  if (nav && 'IntersectionObserver' in window) {
    var mark = document.createElement('div');
    mark.style.cssText = 'position:absolute;top:0;left:0;height:40px;width:1px;pointer-events:none';
    document.body.prepend(mark);
    new IntersectionObserver(function (e) { nav.classList.toggle('is-scrolled', !e[0].isIntersecting); }).observe(mark);
  }

  // --- Phone menu ---
  var burger = document.getElementById('hamburger'), menu = document.getElementById('mobileNav');
  if (burger && menu) {
    var setMenu = function (open) {
      burger.classList.toggle('open', open); menu.classList.toggle('open', open);
      burger.setAttribute('aria-expanded', open); document.body.style.overflow = open ? 'hidden' : '';
    };
    burger.addEventListener('click', function () { setMenu(!menu.classList.contains('open')); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  }

  // --- Reveal on scroll ---
  var revealEls = document.querySelectorAll('.fade-up, .reveal');
  if ('IntersectionObserver' in window && !reduce) {
    var ro = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('visible'); ro.unobserve(e.target); } });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(function (el) { ro.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('visible'); });
  }

  // --- X-ray lens: the cursor shows the blueprint behind the photo ---
  // Photos with no drawn blueprint get one traced live: an edge-detect filter turns them into line work.
  if (document.querySelector('.xray__plan--auto')) {
    // Blur first so texture (concrete, drywall) drops out, trace edges, then keep only strong lines.
    var svg = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="bp-edge" color-interpolation-filters="sRGB">' +
      '<feGaussianBlur stdDeviation="1.6"/>' +
      '<feColorMatrix type="saturate" values="0"/>' +
      '<feConvolveMatrix order="3" kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1" preserveAlpha="true"/>' +
      '<feColorMatrix type="matrix" values="0 0 0 0 .86  0 0 0 0 .94  0 0 0 0 1  26 26 26 0 0"/>' +
      '<feComponentTransfer><feFuncA type="discrete" tableValues="0 .5 1 1 1"/></feComponentTransfer></filter></svg>';
    document.body.insertAdjacentHTML('beforeend', svg);
  }
  document.querySelectorAll('.xray').forEach(function (box) {
    if (reduce) return;
    if (!finePointer) { // phones and tablets: tap to flip between photo and plan
      box.addEventListener('click', function () { box.classList.toggle('is-full'); });
      return;
    }
    var target = 0, r = 0, x = -999, y = -999, raf = 0;
    var R = parseInt(box.dataset.radius || '150', 10);
    var tick = function () {
      r += (target - r) * 0.18;
      box.style.setProperty('--r', r.toFixed(1) + 'px');
      box.style.setProperty('--mx', x + 'px');
      box.style.setProperty('--my', y + 'px');
      raf = Math.abs(target - r) > 0.5 ? requestAnimationFrame(tick) : 0;
    };
    var kick = function () { if (!raf) raf = requestAnimationFrame(tick); };
    var host = box.closest('[data-xray-host]') || box; // the hero listens on the whole section, text included
    host.addEventListener('pointermove', function (e) {
      var b = box.getBoundingClientRect(); x = e.clientX - b.left; y = e.clientY - b.top; kick();
    });
    host.addEventListener('pointerenter', function () { target = R; box.classList.add('is-on'); kick(); });
    host.addEventListener('pointerleave', function () { target = 0; box.classList.remove('is-on'); kick(); });
  });

  // --- The journey: the picture changes as each step reaches the middle of the screen ---
  var steps = document.querySelectorAll('.step');
  var frames = document.querySelectorAll('.journey__visual .frame');
  var count = document.querySelector('.journey__count');
  if (steps.length && 'IntersectionObserver' in window) {
    var so = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var i = [].indexOf.call(steps, e.target);
        steps.forEach(function (s, j) { s.classList.toggle('is-active', j === i); });
        frames.forEach(function (f, j) { f.classList.toggle('is-active', j === i); });
        if (count) count.textContent = (i + 1) + ' / ' + steps.length;
      });
    }, { rootMargin: '-45% 0px -45% 0px' });
    steps.forEach(function (s) { so.observe(s); });
  }

  // --- Hero video: only fetched on capable connections, never with reduced motion ---
  var v = document.querySelector('video[data-src]');
  var conn = navigator.connection || {};
  if (v && !reduce && !conn.saveData && !/2g/.test(conn.effectiveType || '')) {
    v.src = v.dataset.src;
    v.addEventListener('canplay', function () { v.style.opacity = 1; v.play().catch(function () {}); }, { once: true });
  }

  // --- Main buttons lean toward the cursor a little ---
  if (finePointer && !reduce) {
    document.querySelectorAll('.btn--primary.btn--lg, .cta-banner .btn').forEach(function (b) {
      b.addEventListener('pointermove', function (e) {
        var r = b.getBoundingClientRect();
        b.style.transform = 'translate(' + ((e.clientX - r.left - r.width / 2) * 0.18).toFixed(1) + 'px,' + ((e.clientY - r.top - r.height / 2) * 0.28).toFixed(1) + 'px)';
      });
      b.addEventListener('pointerleave', function () { b.style.transform = ''; });
    });
  }

  // --- The plan: every stroke gets pathLength=1 so CSS can draw it in with one dash value ---
  document.querySelectorAll('[data-bp] svg').forEach(function (svg) {
    svg.querySelectorAll('.bp-dim path, .bp-walls rect, .bp-win path, .bp-doors path, .bp-fix path, .bp-elec rect, .bp-elec circle, .bp-elec path, .bp-wire path, .bp-title rect, .bp-title path')
      .forEach(function (el) { el.setAttribute('pathLength', '1'); el.setAttribute('data-draw', ''); });
  });
  // ...then, as the section scrolls past, wipe from the plan to the furnished house (--p goes 0 to 1).
  var bpWrap = document.querySelector('[data-bp-scroll]'), bp = bpWrap && bpWrap.querySelector('[data-bp]');
  if (bpWrap && bp) {
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e, o) {
      if (e[0].isIntersecting) { bp.classList.add('visible'); o.disconnect(); }
    }, { threshold: 0.25 }).observe(bp);
    else bp.classList.add('visible');
    var queued = false;
    var update = function () {
      queued = false;
      var r = bpWrap.getBoundingClientRect(), room = r.height - innerHeight;
      var raw = room > 0 ? -r.top / room : 0;          // 0 when the section reaches the top, 1 when it leaves
      var p = Math.min(1, Math.max(0, (raw - 0.3) / 0.55)); // hold on the plan first, then wipe
      bp.style.setProperty('--p', p.toFixed(3));
    };
    // Scroll-linked on purpose: the wipe follows the reader's own scrolling. Batched to one update per frame.
    addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  }

  // --- Footer year ---
  document.querySelectorAll('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
})();
