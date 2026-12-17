/* Karácsonyi díszítés – papaimatek.hu
 *
 *   KIKAPCSOLÁS: írd át a következő sorban a true-t false-ra, és töltsd fel.
 */
var KARACSONY_BE = true;
/* Biztonsági automatikus vége: ettől a naptól magától sem jelenik meg (null = nincs vége). */
var KARACSONY_VEGE = '2027-01-07';

/* Elemek:
 *   - hóesés (vászon), amely a szövegek, gombok és kártyák fölött elhalványul, így nem takar ki semmit;
 *   - mikulássapka a „Legnépszerűbb” árkártya jobb felső sarkára ültetve;
 *   - magyalág az „Egyéni órák” kártya bal felső sarkán;
 *   - hósapka és lógó gömbdíszek a záró „Kezdjük az első órával” sávon.
 * Minden díszítés SVG/CSS (nem emoji), kattintást nem fog meg.
 */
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
    '.pm-dsz{position:absolute;top:auto;right:auto;bottom:auto;left:auto;pointer-events:none;user-select:none}' +
    '.pm-dsz svg{display:block;width:100%;height:100%;overflow:visible}' +
    /* sapka: a karima átlósan ráül a kártya sarkára, a csúcs kifelé lóg */
    '.pm-sapka{top:-67px;right:-66px;width:112px;height:103px;z-index:3;transform:rotate(40deg);filter:drop-shadow(0 6px 8px rgba(20,33,31,.22))}' +
    /* magyalág a kártya bal felső sarkán */
    '.pm-magyal{top:-34px;left:-32px;width:108px;height:87px;z-index:3;transform:rotate(-8deg);filter:drop-shadow(0 4px 5px rgba(20,33,31,.18))}' +
    /* hósapka a záró sáv tetején */
    '.pm-hosapka{top:-15px;left:0;right:0;height:40px;z-index:2;filter:drop-shadow(0 3px 3px rgba(10,40,35,.16))}' +
    '.pm-gombok{top:10px;right:360px;width:200px;height:120px;z-index:1}' +
    '.pm-gomb{position:absolute;top:0;transform-origin:50% 0;animation:pm-leng 5.5s ease-in-out infinite alternate}' +
    '.pm-gomb:nth-child(2){animation-duration:6.6s;animation-delay:-2s}.pm-gomb:nth-child(3){animation-duration:4.8s;animation-delay:-1s}' +
    '@keyframes pm-leng{from{transform:rotate(-3.5deg)}to{transform:rotate(3.5deg)}}' +
    '@media (prefers-reduced-motion:reduce){.pm-gomb{animation:none}}' +
    /* égősor a nyitó rész tetején */
    '.pm-egosor{top:0;left:0;right:0;height:56px;z-index:2}' +
    '.pm-izzo-feny{animation:pm-vill 2.8s ease-in-out infinite alternate}' +
    '@keyframes pm-vill{from{opacity:.15}to{opacity:.75}}' +
    /* hóember a hullámon */
    '.pm-hoember{width:86px;height:118px;z-index:3;left:calc(22.9% - 43px);bottom:196px;filter:drop-shadow(0 6px 8px rgba(20,33,31,.14))}' +
    '@media (min-width:1200px){.pm-hoember{width:100px;height:137px;left:calc(22.9% - 50px)}}' +
    '@media (prefers-reduced-motion:reduce){.pm-izzo-feny{animation:none;opacity:.45}}' +
    '@media (max-width:1100px){.pm-gombok{right:auto;left:calc(50% - 100px)}}' +
    '@media (max-width:900px){.pm-sapka{top:-50px;right:-14px;width:84px;height:77px;transform:rotate(22deg)}' +
      '.pm-magyal{top:-22px;left:-16px;width:76px;height:61px}' +
      '.final-cta.pm-xmas{padding-top:96px}' +
      '.pm-egosor{height:44px}' +
      '.pm-hoember{left:auto;width:56px;height:77px;right:16px;bottom:2px}' +
      '.hero-wrap.pm-xmas .hero{padding-top:58px}' +
      '.pm-gombok{left:auto;right:34px;width:150px;height:90px;top:8px}' +
      '.pm-gomb svg{transform:scale(.78);transform-origin:50% 0}}'
  );

  // Mikulássapka: álló helyzetben rajzolva, a karima alul; CSS forgatja rá a sarokra.
  var SAPKA = '<svg viewBox="0 0 120 110" aria-hidden="true"><defs>' +
    '<linearGradient id="pmSapkaG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E5404D"/><stop offset=".55" stop-color="#C92A3A"/><stop offset="1" stop-color="#9E1B2B"/></linearGradient>' +
    '<radialGradient id="pmPrem" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".7" stop-color="#F6F8F7"/><stop offset="1" stop-color="#DDE5E2"/></radialGradient></defs>' +
    '<path d="M18 84 C 22 52 36 24 60 15 C 80 8 100 16 107 40 C 100 33 90 32 83 38 C 86 54 95 70 102 84 Z" fill="url(#pmSapkaG)"/>' +
    '<path d="M83 38 C 90 32 100 33 107 40 C 101 28 92 24 84 27 Z" fill="#8C1726" opacity=".55"/>' +
    '<path d="M30 78 C 33 56 44 34 60 24" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="5" stroke-linecap="round"/>' +
    '<path d="M10 82 q6 -8 13 -3 q5 -7 12 -2 q6 -6 12 -1 q6 -6 12 -1 q6 -6 12 0 q6 -5 12 0 q6 -4 11 2 q7 2 6 10 q3 8 -4 12 q-3 7 -11 5 q-6 5 -12 1 q-6 5 -12 0 q-6 5 -12 0 q-6 5 -12 0 q-6 4 -12 -1 q-8 3 -10 -5 q-7 -4 -3 -11 q-2 -6 4 -6 Z" fill="url(#pmPrem)" stroke="#D5DED9" stroke-width=".8"/>' +
    '<circle cx="108" cy="43" r="11.5" fill="url(#pmPrem)" stroke="#D5DED9" stroke-width=".8"/>' +
    '<circle cx="104" cy="39" r="3.2" fill="#fff"/></svg>';

  // Magyalág: két levél a márka zöldjeivel, piros és okker bogyók.
  var MAGYAL = '<svg viewBox="0 0 92 74" aria-hidden="true">' +
    '<path d="M44 44 C 36 30 22 22 6 22 C 10 26 9 30 4 32 C 10 34 12 38 9 43 C 15 42 19 45 19 50 C 24 46 29 47 31 52 C 33 47 38 45 44 44 Z" fill="#163F3A"/>' +
    '<path d="M44 44 C 30 36 18 31 7 28" fill="none" stroke="#3FA592" stroke-width="1.4" stroke-linecap="round"/>' +
    '<path d="M46 44 C 52 28 64 16 82 10 C 80 15 83 19 88 20 C 83 24 83 29 87 33 C 81 33 78 37 79 42 C 73 39 68 41 67 46 C 63 42 57 43 46 44 Z" fill="#2E9A88"/>' +
    '<path d="M46 44 C 58 32 70 22 84 14" fill="none" stroke="#BFE5DC" stroke-width="1.4" stroke-linecap="round"/>' +
    '<circle cx="42" cy="50" r="7" fill="#D62839"/><circle cx="53" cy="52" r="6.2" fill="#C21F32"/><circle cx="47" cy="59" r="6" fill="#E0A63A"/>' +
    '<circle cx="40" cy="48" r="2" fill="#fff" opacity=".7"/><circle cx="51" cy="50" r="1.7" fill="#fff" opacity=".6"/><circle cx="45" cy="57" r="1.6" fill="#fff" opacity=".6"/></svg>';

  // Gömbdísz: zsinór, kupak, gömb fénnyel. h = zsinór hossza, r = sugár.
  function gomb(x, h, r, szin, sotet) {
    var w = r * 2 + 8, H = h + r * 2 + 14, cx = w / 2, id = 'pmG' + Math.round(x);
    return '<div class="pm-gomb" style="left:' + (x - cx) + 'px;width:' + w + 'px;height:' + H + 'px">' +
      '<svg viewBox="0 0 ' + w + ' ' + H + '" aria-hidden="true"><defs><radialGradient id="' + id + '" cx=".35" cy=".32" r=".75">' +
      '<stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".25" stop-color="' + szin + '"/><stop offset="1" stop-color="' + sotet + '"/></radialGradient></defs>' +
      '<line x1="' + cx + '" y1="0" x2="' + cx + '" y2="' + (h + 2) + '" stroke="#CFE3DE" stroke-opacity=".75" stroke-width="1.2"/>' +
      '<rect x="' + (cx - 4) + '" y="' + h + '" width="8" height="7" rx="1.6" fill="#C9A75E"/>' +
      '<circle cx="' + cx + '" cy="' + (h + 6 + r) + '" r="' + r + '" fill="url(#' + id + ')"/>' +
      '<path d="M' + (cx - r * .78) + ' ' + (h + 6 + r) + ' q' + (r * .78) + ' ' + (r * .36) + ' ' + (r * 1.56) + ' 0" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/>' +
      '</svg></div>';
  }
  var GOMBOK = gomb(36, 34, 15, '#E0A63A', '#A8741A') + gomb(92, 62, 12, '#F7FAF9', '#B9CEC8') + gomb(148, 22, 13, '#D62839', '#8E1626');

  // Hósapka útvonala a sáv szélességéhez igazítva (ismételhető ál-véletlen, hogy ne ugráljon).
  function hoUt(W, rad) {
    var s = 7; function r() { s = (s * 9301 + 49297) % 233280; return s / 233280; }
    var x0 = rad * 0.45, x1 = W - rad * 0.45, top = 16, d = 'M' + x0.toFixed(1) + ' ' + (top + 3);
    var x = x0, felso = [], also = [];
    while (x < x1) { var lep = 70 + r() * 110; var nx = Math.min(x1, x + lep); felso.push([nx, top - 10 - r() * 10, (x + nx) / 2]); x = nx; }
    felso.forEach(function (f) { d += ' Q' + f[2].toFixed(1) + ' ' + f[1].toFixed(1) + ' ' + f[0].toFixed(1) + ' ' + (top - 3 + r() * 3).toFixed(1); });
    d += ' Q' + (x1 + 4) + ' ' + (top + 2) + ' ' + x1.toFixed(1) + ' ' + (top + 7);
    x = x1;
    while (x > x0) { var l2 = 34 + r() * 70; var px = Math.max(x0, x - l2); also.push([px, top + 7 + r() * (r() < .3 ? 16 : 6), (x + px) / 2]); x = px; }
    also.forEach(function (a) { d += ' Q' + a[2].toFixed(1) + ' ' + a[1].toFixed(1) + ' ' + a[0].toFixed(1) + ' ' + (top + 6).toFixed(1); });
    return d + ' Z';
  }


  // Hóember: patinazöld sál és sapka, okker bojt, répaorr.
  var HOEMBER = '<svg viewBox="0 0 86 118" aria-hidden="true"><defs>' +
    '<radialGradient id="pmHo" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".72" stop-color="#F2F7F5"/><stop offset="1" stop-color="#D3E3DE"/></radialGradient></defs>' +
    '<path d="M20 70 L4 56 M8 60 L3 62 M66 70 L82 54 M78 58 L83 59" stroke="#7A5A33" stroke-width="2.6" stroke-linecap="round" fill="none"/>' +
    '<ellipse cx="43" cy="112" rx="34" ry="5" fill="#DCE8E4"/>' +
    '<circle cx="43" cy="88" r="25" fill="url(#pmHo)" stroke="#CADBD5" stroke-width="1"/>' +
    '<circle cx="43" cy="56" r="18" fill="url(#pmHo)" stroke="#CADBD5" stroke-width="1"/>' +
    '<circle cx="43" cy="31" r="15" fill="url(#pmHo)" stroke="#CADBD5" stroke-width="1"/>' +
    '<circle cx="43" cy="52" r="2.1" fill="#163F3A"/><circle cx="43" cy="61" r="2.1" fill="#163F3A"/><circle cx="43" cy="82" r="2.3" fill="#163F3A"/>' +
    '<circle cx="37.5" cy="29" r="2" fill="#14211F"/><circle cx="48.5" cy="29" r="2" fill="#14211F"/>' +
    '<path d="M43 33 L56 36 L43 37 Z" fill="#E8892B"/>' +
    '<path d="M37 39 q6 4 12 0" fill="none" stroke="#56605E" stroke-width="1.4" stroke-linecap="round"/>' +
    '<path d="M25 43 Q43 50 61 43 L61 49 Q43 56 25 49 Z" fill="#1F7A6E"/>' +
    '<path d="M52 49 L56 68 L49 68 L47 50 Z" fill="#24877A"/><path d="M50 60 h6 M50 64 h6" stroke="#E0A63A" stroke-width="1.4"/>' +
    '<path d="M28 22 Q43 8 58 22 Q43 18 28 22 Z" fill="#163F3A"/><path d="M29 19 Q43 -2 57 19 Z" fill="#1F7A6E"/>' +
    '<rect x="27" y="17" width="32" height="7" rx="3.5" fill="#163F3A"/><circle cx="43" cy="5" r="5" fill="#E0A63A"/></svg>';

  // Égősor: belógó vezeték, rajta okker, piros, menta és zöld izzók; a fényük lassan pulzál.
  function egosor(W, mobil) {
    var iv = mobil ? 120 : 190, n = Math.max(2, Math.round(W / iv)), lep = W / n, belog = mobil ? 14 : 20;
    var SZ = ['#E0A63A', '#D62839', '#7FCBBE', '#24877A'];
    var d = 'M-10 2', izzok = '', k = 0;
    for (var i = 0; i < n; i++) {
      var a = i * lep, b = a + lep;
      d += ' Q' + (a + lep / 2).toFixed(1) + ' ' + (2 + belog * 2) + ' ' + b.toFixed(1) + ' 2';
      var db = mobil ? 3 : 4;
      for (var j = 1; j <= db; j++) {
        var t = j / (db + 1), px = a + lep * t, py = 2 + 2 * t * (1 - t) * belog * 2, sz = SZ[k % 4], ford = (t - .5) * -40;
        izzok += '<g transform="translate(' + px.toFixed(1) + ' ' + py.toFixed(1) + ') rotate(' + ford.toFixed(0) + ')">' +
          '<circle class="pm-izzo-feny" cx="0" cy="11" r="9" fill="' + sz + '" style="animation-delay:-' + ((k * 0.7) % 2.8).toFixed(1) + 's"/>' +
          '<rect x="-2.6" y="0" width="5.2" height="5" rx="1.2" fill="#56605E"/>' +
          '<path d="M0 4 C 5 6 5.2 13 0 17 C -5.2 13 -5 6 0 4 Z" fill="' + sz + '"/>' +
          '<ellipse cx="-1.4" cy="9" rx="1.2" ry="2.4" fill="#fff" opacity=".55"/></g>';
        k++;
      }
    }
    return '<svg viewBox="0 0 ' + W + ' 56" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + '" fill="none" stroke="#3E4B48" stroke-width="1.4"/>' + izzok + '</svg>';
  }

  function hely(el) { if (el && getComputedStyle(el).position === 'static') el.style.position = 'relative'; return el; }
  function tesz(el, cls, html) {
    if (!el || el.querySelector('.' + cls)) return null;
    hely(el); var d = document.createElement('div'); d.className = 'pm-dsz ' + cls; d.setAttribute('aria-hidden', 'true'); d.innerHTML = html; el.appendChild(d); return d;
  }

  function dekor() {
    tesz(document.querySelector('.price-card.hl'), 'pm-sapka', SAPKA);
    tesz(document.querySelector('.path.p1'), 'pm-magyal', MAGYAL);
    var hw = document.querySelector('.hero-wrap');
    if (hw) {
      hw.classList.add('pm-xmas');
      var eg = tesz(hw, 'pm-egosor', '');
      if (eg) { var egr = function () { eg.innerHTML = egosor(hw.clientWidth, innerWidth <= 900); }; egr(); addEventListener('resize', egr); }
      tesz(innerWidth <= 900 ? (hw.querySelector('.hero') || hw) : hw, 'pm-hoember', HOEMBER);
    }
    var cta = document.querySelector('.final-cta');
    if (cta) {
      cta.classList.add('pm-xmas');
      tesz(cta, 'pm-gombok', GOMBOK);
    }
    [cta, document.querySelector('#folyamat .dark-band')].forEach(function (doboz) {
      var h = tesz(doboz, 'pm-hosapka', '');
      if (!h) return;
      var rajzol = function () {
        var W = doboz.clientWidth, rad = parseFloat(getComputedStyle(doboz).borderTopLeftRadius) || 28;
        h.innerHTML = '<svg viewBox="0 0 ' + W + ' 40" preserveAspectRatio="none" aria-hidden="true"><path d="' + hoUt(W, rad) + '" fill="#FFFFFF" stroke="#D3E3DE" stroke-width="1"/></svg>';
      };
      rajzol(); addEventListener('resize', rajzol);
    });
  }

  function ho() {
    if (document.getElementById('pm-ho')) return;
    var c = document.createElement('canvas'); c.id = 'pm-ho'; c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c);
    var x = c.getContext('2d'), W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2), pelyhek = [];
    // Csendes zónák: szöveg, gomb, kártya. A pehely ezek fölött elhalványul, így semmit nem takar.
    var ZSEL = 'h1,h2,h3,h4,p,li,summary,.lead,.pm-pill,.btn-fill,.btn-line,.btn-white,.price-card,.path-in,.pm-trust-i,.step,.hand,.amt,.chips,.app-strip,input,textarea,select,label,button';
    var zonak = [], zKell = true;
    function zonaFrissit() {
      zKell = false; zonak = [];
      var els = document.querySelectorAll(ZSEL);
      for (var i = 0; i < els.length; i++) {
        var b = els[i].getBoundingClientRect();
        if (b.bottom < -10 || b.top > H + 10 || b.width === 0 || b.height === 0) continue;
        zonak.push([b.left - 8, b.top - 8, b.right + 8, b.bottom + 8]);
      }
    }
    function zonaban(px, py) {
      for (var i = 0; i < zonak.length; i++) { var z = zonak[i]; if (px > z[0] && px < z[2] && py > z[1] && py < z[3]) return true; }
      return false;
    }
    function meret() {
      W = innerWidth; H = innerHeight; c.width = W * dpr; c.height = H * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.round(Math.min(46, Math.max(14, W / 32)));
      while (pelyhek.length < n) pelyhek.push(uj(true));
      pelyhek.length = n; zKell = true;
    }
    function uj(barhol) {
      return { x: Math.random() * W, y: barhol ? Math.random() * H : -12, r: 1.6 + Math.random() * 2.8, v: 0.25 + Math.random() * 0.55,
        sz: Math.random() * Math.PI * 2, szv: 0.004 + Math.random() * 0.01, rot: Math.random() * Math.PI, a: 0.45 + Math.random() * 0.45, k: 1 };
    }
    function pehely(f) {
      if (f.k < 0.03) return;
      x.save(); x.translate(f.x, f.y); x.rotate(f.rot); x.globalAlpha = f.a * f.k;
      x.strokeStyle = '#9DBFB7'; x.lineWidth = Math.max(1, f.r * 0.38); x.lineCap = 'round';
      for (var i = 0; i < 3; i++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(-f.r * 1.6, 0); x.lineTo(f.r * 1.6, 0); x.stroke(); }
      x.restore();
    }
    function rajz(azonnal) {
      if (zKell) zonaFrissit();
      x.clearRect(0, 0, W, H);
      for (var i = 0; i < pelyhek.length; i++) {
        var f = pelyhek[i];
        if (!halk) { f.sz += f.szv; f.y += f.v; f.x += Math.sin(f.sz) * 0.35; f.rot += 0.002; if (f.y > H + 12) { pelyhek[i] = uj(false); continue; } }
        var cel = zonaban(f.x, f.y) ? 0 : 1;
        f.k = (halk || azonnal) ? cel : f.k + (cel - f.k) * 0.12;
        pehely(f);
      }
    }
    var fut = false;
    function loop() { if (!fut) return; rajz(); requestAnimationFrame(loop); }
    function indit() { if (halk) { rajz(true); return; } if (!fut) { fut = true; requestAnimationFrame(loop); } }
    function allj() { fut = false; }
    meret(); zonaFrissit(); rajz(true); indit();
    addEventListener('resize', function () { meret(); if (halk) rajz(true); });
    addEventListener('scroll', function () { zKell = true; if (halk) rajz(true); }, { passive: true });
    setInterval(function () { zKell = true; }, 1000); // késve megjelenő elemek, kinyíló GYIK
    document.addEventListener('visibilitychange', function () { document.hidden ? allj() : indit(); });
    if (window.matchMedia) {
      var mq = matchMedia('(prefers-reduced-motion: reduce)');
      var valt = function () { halk = mq.matches; halk ? (allj(), rajz(true)) : indit(); };
      mq.addEventListener ? mq.addEventListener('change', valt) : mq.addListener && mq.addListener(valt);
    }
  }

  function start() { dekor(); ho(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
