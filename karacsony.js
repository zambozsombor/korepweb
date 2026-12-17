/* Karácsonyi díszítés – papaimatek.hu
 *
 *   KIKAPCSOLÁS: írd át a következő sorban a true-t false-ra, és töltsd fel.
 */
var KARACSONY_BE = true;
/* Biztonsági automatikus vége: ettől a naptól magától sem jelenik meg (null = nincs vége). */
var KARACSONY_VEGE = '2027-01-07';

(function () {
  'use strict';
  if (!KARACSONY_BE) return;
  if (KARACSONY_VEGE && new Date() >= new Date(KARACSONY_VEGE + 'T00:00:00')) return;
  var p = location.pathname;
  // gyakorlás közben ne zavarjon: feladatbank-nézegetők, összeállító, admin
  if (/^\/admin/.test(p) || /^\/(feladatadatbazis|feladatlap-osszeallito|feladataim)(\.html)?$/.test(p) ||
      /^\/erettsegi\/(matek|magyar|tori|angol|nemet|biologia|kemia|fizika|foldrajz)(\.html)?$/.test(p)) return;
  var halk = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function css(t) { var s = document.createElement('style'); s.id = 'pm-xmas-css'; s.textContent = t; document.head.appendChild(s); }
  css(
    '#pm-ho{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:45}' +
    '.pm-sapka{position:absolute;width:74px;height:62px;pointer-events:none;z-index:3;filter:drop-shadow(0 4px 6px rgba(20,33,31,.18))}' +
    '.pm-sapka.jobb{top:-34px;right:-18px;transform:rotate(16deg)}' +
    '.pm-sapka.bal{top:-34px;left:-20px;transform:rotate(-18deg) scaleX(-1)}' +
    '.pm-fenyo{position:absolute;right:70px;top:-128px;width:120px;height:146px;pointer-events:none;z-index:2;filter:drop-shadow(0 8px 10px rgba(20,33,31,.18))}' +
    '@media (max-width:900px){.pm-sapka{width:56px;height:47px}.pm-sapka.jobb{top:-26px;right:-10px}.pm-sapka.bal{top:-26px;left:-10px}.pm-fenyo{right:20px;top:-86px;width:80px;height:97px}}'
  );

  // Mikulássapka (piros sapka, fehér prém és bojt) – SVG, nem emoji
  var SAPKA = '<svg viewBox="0 0 74 62" aria-hidden="true"><path d="M10 46 C 14 24 30 6 52 8 C 62 9 68 16 66 26 C 64 20 58 17 52 19 C 44 22 42 34 44 46 Z" fill="#D62839"/>' +
    '<path d="M52 8 C 62 9 68 16 66 26 C 64 20 58 17 52 19 Z" fill="#B21F30"/>' +
    '<circle cx="66" cy="27" r="7" fill="#FFFFFF" stroke="#DCE3E0" stroke-width="1"/>' +
    '<rect x="4" y="42" width="46" height="14" rx="7" fill="#FFFFFF" stroke="#DCE3E0" stroke-width="1"/></svg>';
  // Fenyőfa a márka zöldjeiből, okker csillaggal és díszekkel
  var FENYO = '<svg viewBox="0 0 92 112" aria-hidden="true">' +
    '<rect x="40" y="94" width="12" height="16" rx="3" fill="#8A6114"/>' +
    '<path d="M46 14 L80 96 H12 Z" fill="#163F3A"/><path d="M46 14 L72 70 H20 Z" fill="#1F6F64"/><path d="M46 14 L64 46 H28 Z" fill="#24877A"/>' +
    '<path d="M46 2 l3.2 6.6 7.2 1-5.2 5 1.3 7.2L46 18.4l-6.5 3.4 1.3-7.2-5.2-5 7.2-1z" fill="#E0A63A"/>' +
    '<circle cx="36" cy="52" r="3.6" fill="#E0A63A"/><circle cx="56" cy="62" r="3.6" fill="#D62839"/><circle cx="44" cy="76" r="3.6" fill="#FFFFFF"/>' +
    '<circle cx="28" cy="86" r="3.6" fill="#D62839"/><circle cx="64" cy="84" r="3.6" fill="#E0A63A"/><circle cx="50" cy="40" r="3" fill="#FFFFFF"/></svg>';

  function dekor() {
    function sapka(el, oldal) {
      if (!el || el.querySelector('.pm-sapka')) return;
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      var d = document.createElement('div'); d.className = 'pm-sapka ' + oldal; d.innerHTML = SAPKA; el.appendChild(d);
    }
    sapka(document.querySelector('.price-card.hl'), 'jobb');
    sapka(document.querySelector('.path.p1'), 'bal');
    var cta = document.querySelector('.final-cta');
    if (cta && !cta.querySelector('.pm-fenyo')) { var f = document.createElement('div'); f.className = 'pm-fenyo'; f.innerHTML = FENYO; cta.appendChild(f); }
  }

  function ho() {
    if (document.getElementById('pm-ho')) return;
    var c = document.createElement('canvas'); c.id = 'pm-ho'; c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c);
    var x = c.getContext('2d'), W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2), pelyhek = [];
    function meret() {
      W = innerWidth; H = innerHeight; c.width = W * dpr; c.height = H * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.round(Math.min(46, Math.max(16, W / 32)));
      while (pelyhek.length < n) pelyhek.push(uj(true));
      pelyhek.length = n;
    }
    function uj(barhol) {
      return { x: Math.random() * W, y: barhol ? Math.random() * H : -12, r: 1.6 + Math.random() * 2.8, v: 0.25 + Math.random() * 0.55,
        sz: Math.random() * Math.PI * 2, szv: 0.004 + Math.random() * 0.01, rot: Math.random() * Math.PI, a: 0.45 + Math.random() * 0.45 };
    }
    function pehely(f) {
      x.save(); x.translate(f.x, f.y); x.rotate(f.rot); x.globalAlpha = f.a;
      x.strokeStyle = '#9DBFB7'; x.lineWidth = Math.max(1, f.r * 0.38); x.lineCap = 'round';
      for (var i = 0; i < 3; i++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(-f.r * 1.6, 0); x.lineTo(f.r * 1.6, 0); x.stroke(); }
      x.restore();
    }
    function rajz() {
      x.clearRect(0, 0, W, H);
      for (var i = 0; i < pelyhek.length; i++) {
        var f = pelyhek[i];
        if (!halk) { f.sz += f.szv; f.y += f.v; f.x += Math.sin(f.sz) * 0.35; f.rot += 0.002; if (f.y > H + 12) { pelyhek[i] = uj(false); continue; } }
        pehely(f);
      }
    }
    var fut = false;
    function loop() { if (!fut) return; rajz(); requestAnimationFrame(loop); }
    function indit() { if (halk) { rajz(); return; } if (!fut) { fut = true; requestAnimationFrame(loop); } }
    function allj() { fut = false; }
    meret(); indit();
    addEventListener('resize', function () { meret(); if (halk) rajz(); });
    document.addEventListener('visibilitychange', function () { document.hidden ? allj() : indit(); });
    if (window.matchMedia) {
      var mq = matchMedia('(prefers-reduced-motion: reduce)');
      var valt = function () { halk = mq.matches; halk ? (allj(), rajz()) : indit(); };
      mq.addEventListener ? mq.addEventListener('change', valt) : mq.addListener && mq.addListener(valt);
    }
  }

  function start() { dekor(); ho(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
