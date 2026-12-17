/* Bal oldali, betoló menü minden oldalon – papaimatek.hu
   A hamburger megnyomására az egész oldal jobbra csúszik, és a bal oldalon megjelenik a menüsor.
   Az oldalak saját kis menüszkriptje a #submenu „open” osztályát kapcsolja; ez a fájl ezt figyeli. */
(function () {
  'use strict';
  if (window.__pmNav) return; window.__pmNav = true;

  var WIDE = '(min-width:100000px)';
  var css = '@media all{'
    + ':root{--pm-navw:min(300px,84vw)}'
    + 'html.pm-nav-on,html.pm-nav-on body{overflow-x:hidden}'
    + 'html body .menu-toggle{display:flex!important}'
    + 'html body #submenu.submenu{position:fixed!important;top:0!important;left:0!important;bottom:0!important;right:auto!important;'
    + 'width:var(--pm-navw)!important;min-width:0!important;max-width:none!important;height:100%!important;margin:0!important;'
    + 'display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:2px!important;'
    + 'padding:calc(18px + env(safe-area-inset-top)) 14px 24px!important;overflow-y:auto!important;'
    + 'background:var(--paper,#FFFFFF)!important;border:0!important;border-right:1px solid var(--line,#DCE3E0)!important;border-radius:0!important;'
    + 'box-shadow:none!important;z-index:1000!important;opacity:1!important;visibility:hidden!important;pointer-events:none!important;'
    + 'transform:translateX(-100%)!important;transition:transform .32s cubic-bezier(.2,.8,.2,1),visibility 0s linear .32s!important}'
    + 'html body #submenu.submenu.open{transform:none!important;visibility:visible!important;pointer-events:auto!important;'
    + 'box-shadow:8px 0 30px rgba(29,39,51,.12)!important;transition:transform .32s cubic-bezier(.2,.8,.2,1),visibility 0s!important}'
    + 'html body #submenu .submenu-title{display:block!important;font:700 12.5px/1.2 var(--sans,system-ui,sans-serif)!important;letter-spacing:.08em;text-transform:uppercase;'
    + 'color:var(--muted,#56605E)!important;padding:6px 14px 10px!important;margin:0!important}'
    + 'html body #submenu.submenu a{display:flex!important;align-items:center;gap:10px;white-space:normal!important;text-decoration:none!important;'
    + 'color:var(--ink,#14211F)!important;font:600 18px/1.25 var(--sans,system-ui,sans-serif)!important;padding:13px 14px!important;border-radius:10px!important;background:transparent}'
    + 'html body #submenu.submenu a:hover{background:var(--hover,#EDF4F1)!important}'
    + 'html body #submenu.submenu a[aria-current="page"]{background:var(--patina-soft,#E3EFEB)!important;color:var(--patina-d,#163F3A)!important}'
    + 'html body #submenu.submenu a.pm-nav-app{color:var(--patina,#1F7A6E)!important}'
    + '.pm-nav-shade{position:fixed;inset:0;z-index:999;background:rgba(29,39,51,.28);opacity:0;visibility:hidden;'
    + 'transition:opacity .32s,visibility 0s linear .32s;cursor:pointer}'
    + 'html.pm-nav-on .pm-nav-shade{opacity:1;visibility:visible;transition:opacity .32s,visibility 0s}'
    + 'body.pm-nav-anim>*:not(#submenu):not(.pm-nav-shade){transition:translate .32s cubic-bezier(.2,.8,.2,1)}'
    + 'html.pm-nav-on body>*:not(#submenu):not(.pm-nav-shade){translate:var(--pm-navw) 0}'
    + '}'
    + '@media (prefers-reduced-motion:reduce){html body #submenu.submenu,body.pm-nav-anim>*{transition:none!important}}';

  function init() {
    var nav = document.getElementById('submenu'), tg = document.getElementById('menuToggle');
    if (!nav || !tg) return;
    var st = document.createElement('style'); st.id = 'pm-nav-css'; st.textContent = css;
    document.head.appendChild(st);

    /* keskeny kijelzőn a menü a <body> közvetlen gyereke lesz (betoló menü), asztalin a fejlécben marad */
    var home = nav.parentNode, mq = window.matchMedia ? window.matchMedia(WIDE) : null;
    var shade = document.createElement('div'); shade.className = 'pm-nav-shade'; shade.setAttribute('aria-hidden', 'true');
    function place() {
      if (mq && mq.matches) { nav.classList.remove('open'); if (nav.parentNode !== home) home.appendChild(nav); }
      else if (nav.parentNode !== document.body) document.body.insertBefore(nav, document.body.firstChild);
      if (shade.parentNode !== document.body) document.body.insertBefore(shade, nav.parentNode === document.body ? nav.nextSibling : document.body.firstChild);
    }
    place();
    if (mq) { if (mq.addEventListener) mq.addEventListener('change', function () { place(); sync(); }); else if (mq.addListener) mq.addListener(function () { place(); sync(); }); }
    nav.setAttribute('aria-label', 'Főmenü');

    /* az aktuális oldal jelölése */
    var here = location.pathname.replace(/index\.html$/, '');
    Array.prototype.forEach.call(nav.querySelectorAll('a[href]'), function (a) {
      var u; try { u = new URL(a.getAttribute('href'), location.href); } catch (e) { return; }
      if (/matekozz-app/.test(u.pathname)) a.classList.add('pm-nav-app');
      var p = u.pathname.replace(/index\.html$/, '');
      if (!a.hasAttribute('aria-current') && !u.hash && u.host === location.host && p === here && p !== '/') a.setAttribute('aria-current', 'page');
    });

    var html = document.documentElement, timer;
    function sync() {
      var open = nav.classList.contains('open');
      if (open === html.classList.contains('pm-nav-on')) return;
      clearTimeout(timer);
      document.body.classList.add('pm-nav-anim');
      html.classList.toggle('pm-nav-on', open);
      tg.classList.toggle('open', open);
      tg.setAttribute('aria-expanded', open ? 'true' : 'false');
      tg.setAttribute('aria-label', open ? 'Menü bezárása' : 'Menü megnyitása');
      if (open) { var f = nav.querySelector('a'); if (f) try { f.focus({ preventScroll: true }); } catch (e) {} }
      timer = setTimeout(function () { if (!open) document.body.classList.remove('pm-nav-anim'); }, 360);
    }
    function close() { nav.classList.remove('open'); sync(); }
    new MutationObserver(sync).observe(nav, { attributes: true, attributeFilter: ['class'] });
    shade.addEventListener('click', close);
    nav.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('open')) { close(); try { tg.focus(); } catch (_) {} } });
    window.addEventListener('pageshow', function (e) { if (e.persisted) close(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

/* Karácsonyi díszítés betöltése – a be/ki kapcsoló a karacsony.js első soraiban van */
(function () {
  if (document.getElementById('pm-xmas-js')) return;
  var s = document.createElement('script'); s.id = 'pm-xmas-js'; s.defer = true;
  s.src = 'https://www.papaimatek.hu/karacsony.js';
  (document.head || document.documentElement).appendChild(s);
})();
