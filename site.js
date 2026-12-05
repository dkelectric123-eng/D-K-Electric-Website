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
  // The lens rests on a "home" spot (data-home = fraction of the photo, e.g. the panel lineup), opens on
  // its own after load, glides to the cursor when the mouse moves, and glides back when the mouse rests
  // or leaves. Phones: it rests on home, and a tap shows the whole "after".
  document.querySelectorAll('.xray').forEach(function (box) {
    var img = box.querySelector(':scope > img');
    var R = parseInt(box.dataset.radius || '150', 10);
    var home = (box.dataset.home || '0.5,0.5').split(',').map(Number);
    var x = 0, y = 0, tx = 0, ty = 0, r = 0, tr = 0, raf = 0, idle = 0, full = false;
    var homeXY = function () { // where data-home lands on screen, allowing for object-fit: cover and any transform
      var b = box.getBoundingClientRect(), ir = img.getBoundingClientRect();
      var nw = img.naturalWidth || 16, nh = img.naturalHeight || 9, s = Math.max(ir.width / nw, ir.height / nh);
      return [ir.left - b.left + (ir.width - nw * s) / 2 + home[0] * nw * s, ir.top - b.top + (ir.height - nh * s) / 2 + home[1] * nh * s];
    };
    var paint = function () {
      box.style.setProperty('--r', r.toFixed(1) + 'px');
      box.style.setProperty('--mx', x.toFixed(1) + 'px');
      box.style.setProperty('--my', y.toFixed(1) + 'px');
    };
    var tick = function () {
      x += (tx - x) * 0.14; y += (ty - y) * 0.14; r += (tr - r) * 0.12;
      paint();
      raf = (Math.abs(tx - x) + Math.abs(ty - y) + Math.abs(tr - r) > 0.5) ? requestAnimationFrame(tick) : 0;
    };
    var kick = function () { if (!raf) raf = requestAnimationFrame(tick); };
    var rest = function () { var h = homeXY(); tx = h[0]; ty = h[1]; tr = full ? Math.hypot(box.clientWidth, box.clientHeight) : R; box.classList.add('is-on'); kick(); };
    var start = function () {
      var h = homeXY(); x = tx = h[0]; y = ty = h[1];
      if (reduce) { r = tr = R; box.classList.add('is-on'); paint(); return; }
      setTimeout(rest, 700);
    };
    if (img.complete) start(); else img.addEventListener('load', start, { once: true });
    addEventListener('resize', function () { if (!raf) { var h = homeXY(); x = tx = h[0]; y = ty = h[1]; paint(); } });
    if (!finePointer) { // phones and tablets: tap to show the whole picture, tap again to go back to the lens
      box.addEventListener('click', function () { full = !full; rest(); });
      return;
    }
    var host = box.closest('[data-xray-host]') || box; // the hero listens on the whole section, text included
    host.addEventListener('pointermove', function (e) {
      var b = box.getBoundingClientRect(); tx = e.clientX - b.left; ty = e.clientY - b.top; tr = R;
      if (reduce) { x = tx; y = ty; paint(); } else kick();
      clearTimeout(idle); idle = setTimeout(rest, 2200);
    });
    host.addEventListener('pointerleave', function () { clearTimeout(idle); idle = setTimeout(rest, 400); });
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
    var queued = false;
    var update = function () {
      queued = false;
      var r = bpWrap.getBoundingClientRect(), room = r.height - innerHeight;
      var raw = room > 0 ? -r.top / room : 0;            // 0 when the section reaches the top, 1 when it leaves
      var clamp = function (v) { return Math.min(1, Math.max(0, v)); };
      var d = reduce ? 1 : clamp((raw + 0.08) / 0.5);    // first half: the plan draws itself
      var p = clamp((raw - 0.58) / 0.36);                 // second half: wipe to the furnished house
      bp.style.setProperty('--d', d.toFixed(3));
      bp.style.setProperty('--p', p.toFixed(3));
      bp.classList.toggle('is-drawn', d >= 0.999);
    };
    // Scroll-linked on purpose: the wipe follows the reader's own scrolling. Batched to one update per frame.
    addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  }

  // --- Area map: drag to pan, buttons or (after a click) the wheel to zoom, bolts open a card ---
  document.querySelectorAll('[data-am]').forEach(function (box) {
    var svg = box.querySelector('svg'), vb0 = svg.viewBox.baseVal, W = vb0.width, H = vb0.height;
    var v = { x: 0, y: 0, w: W, h: H }, card = box.querySelector('.am-card');
    var ar = function () { var r = svg.getBoundingClientRect(); return r.width / Math.max(1, r.height); };
    var set = function () { // the view always has the box's shape, so the map fills it at any size
      var a = ar(), maxW = Math.max(W, H * a);
      v.w = Math.min(maxW, Math.max(W / 10, v.w)); v.h = v.w / a;
      v.x = v.w >= W ? (W - v.w) / 2 : Math.min(W - v.w, Math.max(0, v.x));
      v.y = v.h >= H ? (H - v.h) / 2 : Math.min(H - v.h, Math.max(0, v.y));
      svg.setAttribute('viewBox', v.x + ' ' + v.y + ' ' + v.w + ' ' + v.h);
      box.style.setProperty('--z', (Math.max(W, H * a) / v.w).toFixed(2));
    };
    var zoomAt = function (f, cx, cy) { // cx, cy in 0..1 of the box
      var nw = v.w / f, nh = nw / ar();
      v.x += (v.w - nw) * cx; v.y += (v.h - nh) * cy; v.w = nw; v.h = nh; set();
    };
    var focus = box.dataset.focus && svg.querySelector('[data-town="' + box.dataset.focus + '"]');
    var home = function () {
      // Whole-area view starts on the Fox Valley and DuPage towns; town pages start on that town.
      var c = focus ? focus.transform.baseVal.consolidate().matrix : { e: W * 0.5, f: H * 0.5 };
      v.w = focus ? W / 4 : W; v.h = v.w / ar(); v.x = c.e - v.w / 2; v.y = c.f - v.h / 2;
      set();
    };
    home();
    addEventListener('resize', set);
    var drag = null;
    svg.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.am-pin')) return;
      box.classList.add('is-active'); drag = { x: e.clientX, y: e.clientY, vx: v.x, vy: v.y }; svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var r = svg.getBoundingClientRect();
      v.x = drag.vx - (e.clientX - drag.x) * v.w / r.width; v.y = drag.vy - (e.clientY - drag.y) * v.h / r.height; set();
    });
    svg.addEventListener('pointerup', function () { drag = null; });
    svg.addEventListener('wheel', function (e) { // only once the visitor has clicked into the map: page scrolling stays normal
      if (!box.classList.contains('is-active')) return;
      e.preventDefault();
      var r = svg.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    }, { passive: false });
    document.addEventListener('pointerdown', function (e) { if (!box.contains(e.target)) box.classList.remove('is-active'); });
    box.querySelectorAll('[data-zoom]').forEach(function (b) {
      b.addEventListener('click', function () { var z = +b.dataset.zoom; if (z === 0) home(); else zoomAt(z > 0 ? 1.5 : 1 / 1.5, .5, .5); });
    });
    var show = function (pin) {
      card.querySelector('.am-card__name').textContent = pin.dataset.name;
      card.querySelector('.am-card__county').textContent = pin.dataset.county;
      card.querySelector('.am-card__blurb').textContent = pin.dataset.blurb;
      var a = card.querySelector('.am-card__link'), here = focus === pin;
      a.textContent = (here ? (box.dataset.book || 'Book a visit in') + ' ' + pin.dataset.name : pin.dataset.link) + ' \u2192';
      a.href = here ? (box.dataset.bookHref || '/book') : pin.getAttribute('href');
      card.hidden = false;
      svg.querySelectorAll('.am-pin').forEach(function (p) { p.classList.toggle('is-on', p === pin); });
    };
    svg.querySelectorAll('.am-pin').forEach(function (pin) {
      pin.addEventListener('pointerenter', function () { show(pin); });
      pin.addEventListener('focus', function () { show(pin); });
      pin.addEventListener('click', function (e) { if (!finePointer && pin.getAttribute('aria-current') !== 'true') { e.preventDefault(); show(pin); pin.setAttribute('aria-current', 'true'); } });
    });
    if (focus) show(focus);
  });

  // --- Footer year ---
  document.querySelectorAll('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
})();

/* GoHighLevel website tracking (Jaimen, 2026-12-04): page views and contact-form
   sends go into Danny's GoHighLevel account. Only on the live site and its Netlify
   draft deploys; local copies don't count. Explained on /privacy and /es/privacidad.
   If D&K ever leaves Keenversion: delete this block and the two msgsndr /
   leadconnectorhq entries in _headers. */
(function () {
  try {
    if (!/(^|\.)dkelectricllc\.com$|--cute-dango-9515f3\.netlify\.app$/.test(location.hostname)) return; // live site + its draft deploys
    var t = document.createElement('script');
    t.src = 'https://link.msgsndr.com/js/external-tracking.js';
    t.setAttribute('data-tracking-id', 'tk_3ed073ffcb3b40d8b113c1da3b73d02d');
    t.defer = true;
    document.body.appendChild(t);
  } catch (e) { /* tracking must never break the page */ }
})();
