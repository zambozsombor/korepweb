/* Felső, becsukható ajánló (ingyenes első óra + Matekozz Milóval! app, váltakozva) + a „8 hét” ajánló – papaimatek.hu */
(function () {
  var p = location.pathname;
  /* „8 alkalmas online felvételi felkészítő”: 2027. jan. 22-ig a 8. osztályos oldalakon */
  var PROG_VEGE = Date.UTC(2027, 0, 22, 16, 0);
  var feladatoldal = /^\/(felveteli|temakor)\//.test(p);
  var bank = p === '/feladatadatbazis.html';
  var PROGRAM_AKTIV = false; // a 8 alkalmas program ajánlója kikapcsolva (újraindításkor: true + új PROG_VEGE)
  var program = PROGRAM_AKTIV && (feladatoldal || bank) && Date.now() < PROG_VEGE;
  function esemeny(hely) { try { if (window.gtag) gtag('event', 'program_cta', { program: '8het', hely: hely }); } catch (e) {} }
  function stilus(css, id) { if (document.getElementById(id)) return; var st = document.createElement('style'); st.id = id; st.textContent = css; document.head.appendChild(st); }

  /* feladatsor- és témakör-oldalak: egy visszafogott, oldalba illő ajánló a gombok alatt (felső sáv nélkül) */
  if (program && feladatoldal) {
    var kartya = function () {
      if (document.querySelector('.pm8c')) return;
      var main = document.querySelector('main'); if (!main) return;
      var utan = main.querySelector('.pdfrow') || main.querySelector('p.lead') || main.querySelector('h1');
      if (!utan) return;
      stilus(".pm8c{display:flex;align-items:center;gap:12px 18px;flex-wrap:wrap;background:#FFFFFD;border:1px solid #DCE0DA;border-left:4px solid #1F6F64;border-radius:12px;padding:12px 16px;margin:18px 0 22px;font-family:\"Alegreya Sans\",system-ui,sans-serif;color:#1D2733;line-height:1.4}.pm8c-tx{flex:1 1 320px;font-size:15.5px}.pm8c-tx b{font-weight:800}.pm8c-n{display:inline-block;background:#F3DE9A;color:#1D2733;font-size:11.5px;font-weight:800;letter-spacing:.08em;border-radius:6px;padding:1px 6px;margin-right:6px;vertical-align:1px}.pm8c-tx .pm8c-s{display:block;color:#5B6672;font-size:14.5px;margin-top:2px}.pm8c-go{flex:none;display:inline-flex;align-items:center;white-space:nowrap;border:1.5px solid #1F6F64;color:#1F6F64;font-weight:800;font-size:14.5px;text-decoration:none;border-radius:999px;padding:7px 14px}.pm8c-go:hover{background:#1F6F64;color:#fff}", 'pm8c-css');
      var w = document.createElement('div'); w.innerHTML = "<aside class=\"pm8c\" aria-label=\"8 alkalmas online felvételi felkészítő\"><div class=\"pm8c-tx\"><span class=\"pm8c-n\">ÚJ</span><b>8 alkalmas online felvételi felkészítő 8. osztályosoknak</b><span class=\"pm8c-s\">8 × 60 perc · minden órán egy teljes felvételi feladatsor · visszanézhető órák · 19 990 Ft (kevesebb mint 2 500 Ft / alkalom)</span></div><a class=\"pm8c-go\" href=\"/8het-8feladatsor\">Részletek →</a></aside>";
      var el = w.firstChild; el.querySelector('a').addEventListener('click', function () { esemeny('feladatoldal'); });
      utan.insertAdjacentElement('afterend', el);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', kartya); else kartya();
    return;
  }

  /* felső ajánló: két, pár másodpercenként csúszva váltakozó kártya – ingyenes első óra + Matekozz Milóval! app */
  var KEY = 'pm_promo_closed_until', DAYS = 7;
  try { if (Date.now() < +(localStorage.getItem(KEY) || 0)) return; } catch (e) {}
  var oraTxt;
  if (/^\/erettsegi\//.test(p)) {
    oraTxt = /(magyar|tori|angol|nemet|biologia|kemia|fizika|foldrajz)\.html$/.test(p)
      ? '<b>Matekból is segítség kell?</b> Egyéni korrepetálás középiskolásoknak, Pápán vagy online – az első óra ingyenes.'
      : '<b>Elakadtál a matekkal?</b> Egyéni korrepetálás, érettségire is – Pápán vagy online, az első óra ingyenes.';
  } else if (p === '/' || p === '/index.html') {
    oraTxt = '<b>Az első óra ingyenes.</b> Válassz szabad időpontot – Pápán, Ugodon vagy online.';
  } else {
    oraTxt = '<b>Felvételire készülsz?</b> Egyéni matek felkészítés 4., 6. és 8. osztályosoknak – Pápán vagy online, az első óra ingyenes.';
  }
  var ua = navigator.userAgent || '', IOS = /iPhone|iPad|iPod/i.test(ua), ANDROID = /Android/i.test(ua);
  var PLAY = 'https://play.google.com/store/apps/details?id=hu.papaimatek.matekozz&referrer=utm_source%3Dweboldal';
  var appTxt = '<b>Új app: Matekozz Milóval!</b> Felvételi gyakorló 8. osztályosoknak – rövid leckék, próbafelvételi, Miló, a kapibara.';
  var KAL = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4"/></svg>';
  var css = '.pm-promo{background:#EEF4F1;border-bottom:1px solid #D3E2DC;font-family:"Alegreya Sans",system-ui,sans-serif;color:#1D2733}'
    + '.pm-promo-in{max-width:1100px;margin:0 auto;padding:8px 46px 8px 14px;position:relative}'
    + '.pm-promo-vp{overflow:hidden;border-radius:14px}'
    + '.pm-promo-tr{display:flex;transition:transform .6s cubic-bezier(.65,0,.35,1)}'
    + '.pm-promo-k{flex:0 0 100%;display:flex;align-items:center;gap:12px;padding:9px 14px;border-radius:14px;min-height:58px;box-sizing:border-box}'
    + '.pm-promo-k.ora{background:#fff;border:1px solid #D3E2DC}'
    + '.pm-promo-k.app{background:#22104A;color:#fff}'
    + '.pm-promo-ic{flex:none;width:40px;height:40px;border-radius:11px;display:grid;place-items:center;background:#D5E6E1;color:#1F6F64}'
    + '.pm-promo-k.app .pm-promo-ic{background:none;overflow:hidden}.pm-promo-k.app .pm-promo-ic img{width:40px;height:40px;border-radius:11px;display:block}'
    + '.pm-promo-tx{flex:1;min-width:0;font-size:15.5px;line-height:1.3}.pm-promo-tx b{font-weight:800}'
    + '.pm-promo-k.app .pm-promo-tx{color:rgba(255,255,255,.88)}.pm-promo-k.app .pm-promo-tx b{color:#fff}'
    + '.pm-promo-go{flex:none;display:inline-flex;align-items:center;white-space:nowrap;background:#1F6F64;color:#fff;font-weight:800;text-decoration:none;border-radius:999px;padding:8px 15px;font-size:14.5px}'
    + '.pm-promo-go:hover{background:#185A51}'
    + '.pm-promo-k.app .pm-promo-go{background:#4FD6C4;color:#12082B}.pm-promo-k.app .pm-promo-go:hover{background:#7BE3D5}'
    + '.pm-promo-k.app .pm-promo-ios{flex:none;font-size:13px;color:rgba(255,255,255,.7);white-space:nowrap}'
    + '.pm-promo-dots{display:flex;justify-content:center;gap:6px;margin-top:6px}'
    + '.pm-promo-dots button{width:7px;height:7px;padding:0;border:0;border-radius:99px;background:#B9CBC4;cursor:pointer;transition:width .3s,background .3s}'
    + '.pm-promo-dots button.on{width:20px;background:#1F6F64}'
    + '.pm-promo-x{position:absolute;right:8px;top:14px;width:30px;height:30px;border:0;border-radius:50%;background:transparent;color:#1D2733;font-size:20px;line-height:1;cursor:pointer}'
    + '.pm-promo-x:hover{background:rgba(29,39,51,.08)}'
    + '@media(max-width:640px){.pm-promo-in{padding:7px 40px 7px 10px}.pm-promo-k{gap:10px;padding:8px 10px;align-items:center}.pm-promo-tx{font-size:13.8px}.pm-promo-go{padding:7px 11px;font-size:13px}.pm-promo-ic,.pm-promo-k.app .pm-promo-ic img{width:34px;height:34px}.pm-promo-x{right:4px;top:12px}}'
    + '.pm-promo .pm-r{display:none}'
    + '@media(max-width:640px){.pm-promo .pm-l{display:none}.pm-promo .pm-r{display:inline}}'
    + '@media(max-width:360px){.pm-promo-ic{display:none}}'
    + '@media(prefers-reduced-motion:reduce){.pm-promo-tr{transition:none}}';
  function appKatt(e) {
    try { if (window.gtag) gtag('event', 'app_letoltes', { hely: 'felso-ajanlo', oldal: p }); } catch (x) {}
    if (!ANDROID) return; // gépen a Play weboldala nyílik új lapon
    e.preventDefault();
    var t = setTimeout(function () { if (!document.hidden) location.href = PLAY; }, 1500);
    document.addEventListener('visibilitychange', function () { if (document.hidden) clearTimeout(t); }, { once: true });
    location.href = 'intent://details?id=hu.papaimatek.matekozz#Intent;scheme=market;package=com.android.vending;S.browser_fallback_url=' + encodeURIComponent(PLAY) + ';end';
  }
  function mount() {
    var head = document.querySelector('header'); if (!head || document.querySelector('.pm-promo')) return;
    stilus(css, 'pm-promo-css');
    var bar = document.createElement('div'); bar.className = 'pm-promo'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-roledescription', 'körhinta'); bar.setAttribute('aria-label', 'Ajánló');
    bar.innerHTML = '<div class="pm-promo-in"><div class="pm-promo-vp"><div class="pm-promo-tr">'
      + '<div class="pm-promo-k ora" aria-roledescription="dia"><span class="pm-promo-ic">' + KAL + '</span><span class="pm-promo-tx"><span class="pm-l">' + oraTxt + '</span><span class="pm-r"><b>Az első óra ingyenes</b> – Pápán vagy online</span></span><a class="pm-promo-go" href="/jelentkezes.html">Ingyenes első óra →</a></div>'
      + '<div class="pm-promo-k app" aria-roledescription="dia"><span class="pm-promo-ic"><img src="/matekozz-ikon.webp" width="40" height="40" alt=""></span><span class="pm-promo-tx"><span class="pm-l">' + appTxt + '</span><span class="pm-r"><b>Új app: Matekozz Milóval!</b> Felvételi gyakorló app</span></span>'
      + (IOS ? '<span class="pm-promo-ios"><span class="pm-l">Androidra · iPhone-ra hamarosan</span><span class="pm-r">Androidra</span></span>' : '<a class="pm-promo-go" href="' + PLAY + '" target="_blank" rel="noopener">Letöltés →</a>') + '</div>'
      + '</div></div><div class="pm-promo-dots"><button type="button" aria-label="1. ajánló"></button><button type="button" aria-label="2. ajánló"></button></div>'
      + '<button class="pm-promo-x" type="button" aria-label="Ajánló bezárása" title="Bezárás">×</button></div>';
    var tr = bar.querySelector('.pm-promo-tr'), dots = bar.querySelectorAll('.pm-promo-dots button'), lapok = bar.querySelectorAll('.pm-promo-k'), i = 0, timer = null, all = false;
    function mutat(n) {
      i = (n + 2) % 2; tr.style.transform = 'translateX(' + (-100 * i) + '%)';
      dots.forEach(function (d, k) { d.classList.toggle('on', k === i); });
      lapok.forEach(function (l, k) { l.setAttribute('aria-hidden', String(k !== i)); l.querySelectorAll('a').forEach(function (a) { a.tabIndex = k === i ? 0 : -1; }); });
    }
    function indit() { clearInterval(timer); timer = setInterval(function () { if (!all && !document.hidden) mutat(i + 1); }, 6000); }
    dots.forEach(function (d, k) { d.onclick = function () { mutat(k); indit(); }; });
    bar.addEventListener('mouseenter', function () { all = true; }); bar.addEventListener('mouseleave', function () { all = false; });
    bar.addEventListener('focusin', function () { all = true; }); bar.addEventListener('focusout', function () { all = false; });
    var x0 = null; // húzás telefonon
    bar.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    bar.addEventListener('touchend', function (e) { if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40) { mutat(i + (dx < 0 ? 1 : -1)); indit(); } }, { passive: true });
    var appA = bar.querySelector('.pm-promo-k.app a'); if (appA) appA.addEventListener('click', appKatt);
    bar.querySelector('.pm-promo-k.ora a').addEventListener('click', function () { try { if (window.gtag) gtag('event', 'ora_cta', { hely: 'felso-ajanlo', oldal: p }); } catch (x) {} });
    bar.querySelector('.pm-promo-x').onclick = function () {
      clearInterval(timer); bar.remove(); try { localStorage.setItem(KEY, String(Date.now() + DAYS * 864e5)); } catch (e) {}
    };
    head.insertAdjacentElement('afterend', bar);
    mutat(0); indit();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
