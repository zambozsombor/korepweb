/* papaimatek.hu – görgetéses megjelenési animációk (2026-12)
   Csak akkor rejt el bármit, ha a szkript fut és a felhasználó nem kért csökkentett mozgást. */
(function () {
  'use strict';
  if (window.__pmAnim) return; window.__pmAnim = true;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) return;
  var html = document.documentElement;
  html.classList.add('pm-anim');

  /* mit animáljunk: [szelektor, effekt] – a csoportok gyerekei egymás után, késleltetve jelennek meg */
  var GROUPS = '.paths,.pricing,.steps,.faq-list,.chips,.pm-trust-in,.pf-in,.grid,ul.tasks,.choose-grid,.yrnav,.hubnav,.pb-chips,.cols,.problem-grid,.services,.facts,.feat .shots,.pcards';
  var SINGLE = [
    ['.sec-h,.page-head,.about-h,.crumb,body.pm-static main>h1,body.pm-static .lead,body.pm-static main>h2,.top>.brand,.intro,.price-foot', 'up'],
    ['.about,.app-strip,.dark-band,.final-cta,.cta-inner,.pm-social-in,.doc,.jf,.gate,.seo-about,.er-cta-in,.ptable', 'rise'],
    ['.bank>div:first-child,.feat .txt', 'left'],
    ['.mock,.feat:nth-of-type(even) .txt', 'right'],
    ['.avatar', 'zoom']
  ];
  var seen = new WeakSet(), list = [];
  function tag(el, fx, delay) {
    if (seen.has(el) || el.closest('header.pm-header,#submenu,.pm-overlay,.viewer,.panel,.results,.hero-wrap')) return;
    seen.add(el); el.setAttribute('data-anim', fx); if (delay) el.style.setProperty('--ad', delay + 'ms'); list.push(el);
  }
  function scan() {
    document.querySelectorAll(GROUPS).forEach(function (g) {
      Array.prototype.forEach.call(g.children, function (c, i) { tag(c, 'pop', Math.min(i, 8) * 90); });
    });
    SINGLE.forEach(function (p) { document.querySelectorAll(p[0]).forEach(function (el) { tag(el, p[1], 0); }); });
    document.querySelectorAll('.reveal').forEach(function (el) { tag(el, el.getAttribute('data-anim') || 'up', 0); });
    list.forEach(function (el) { io.observe(el); });
  }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      /* 12% látszódjon – de a képernyőnél jóval magasabb elem (pl. ÁSZF telefonon) ezt sosem érné el, az azonnal megjelenik */
      if (e.intersectionRatio < 0.12 && e.boundingClientRect.height < window.innerHeight * 3) return;
      var el = e.target; el.classList.add('in', 'is-visible'); io.unobserve(el);
      if (el.matches('.pm-trust-i,.fact') || el.querySelector('.pm-trust-i b,.fact b')) count(el);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: [0, 0.12] });

  /* számláló: 4 000+, 100 000+, 1700 … felpörög */
  function count(root) {
    var bs = root.matches('.pm-trust-i,.fact') ? [root.querySelector('b')] : root.querySelectorAll('.pm-trust-i b,.fact b');
    Array.prototype.forEach.call(bs, function (b) {
      if (!b || b.__c) return; b.__c = 1;
      var t = b.textContent, m = t.match(/^(\d[\d\s]*)(.*)$/);
      if (!m || /–|-/.test(t)) return;
      var num = m[1].replace(/\s+$/, ''), sp = m[1].slice(num.length), target = parseInt(num.replace(/\s/g, ''), 10), suf = sp + m[2], sep = /\s/.test(num);
      var t0 = null, dur = 1400;
      function fmt(n) { var s = String(n); return sep ? s.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') : s; }
      function step(ts) {
        if (!t0) t0 = ts; var k = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        b.textContent = fmt(Math.round(target * e)) + suf; if (k < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  }

  /* fejléc: görgetéskor finom árnyék */
  var hd = document.querySelector('header.pm-header');
  function onScroll() { if (hd) hd.classList.toggle('scrolled', window.scrollY > 8); }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* főoldali hős: betöltéskor lépcsőzetes belépés, a firkák lebegnek, a hullám kirajzolódik */
  function hero() {
    var h = document.querySelector('.hero-wrap'); if (!h) return;
    h.classList.add('hero-anim');
    requestAnimationFrame(function () { requestAnimationFrame(function () { h.classList.add('go'); }); });
    var doodles = h.querySelectorAll('.doodle');
    if (doodles.length && window.innerWidth > 900) {
      window.addEventListener('scroll', function () {
        var y = window.scrollY; if (y > 900) return;
        doodles.forEach(function (d, i) { d.style.setProperty('--py', (y * (i % 2 ? -0.12 : 0.18)).toFixed(1) + 'px'); });
      }, { passive: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { scan(); hero(); });
  else { scan(); hero(); }
  /* később betöltött tartalom (pl. listák) */
  window.addEventListener('load', function () { setTimeout(scan, 300); });
})();
