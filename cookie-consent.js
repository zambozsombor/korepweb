/* papaimatek.hu — süti-hozzájárulás (Google Consent Mode v2)
   A gtag inline snippet már 'denied' alapértelmezett hozzájárulást állít be,
   és 'granted'-re vált, ha korábban elfogadták (localStorage: pm_cookie_consent).
   Ez a script csak a sávot jeleníti meg, ha még nincs döntés. */
(function () {
  var KEY = 'pm_cookie_consent';
  var stored = null;
  try { stored = localStorage.getItem(KEY); } catch (e) {}
  if (stored === 'granted' || stored === 'denied') return; // már döntött

  function apply(granted) {
    try { localStorage.setItem(KEY, granted ? 'granted' : 'denied'); } catch (e) {}
    if (typeof window.gtag === 'function') {
      gtag('consent', 'update', { 'analytics_storage': granted ? 'granted' : 'denied' });
    }
    hide();
  }
  var bar = null;
  function hide() { if (bar && bar.parentNode) bar.parentNode.removeChild(bar); }

  function show() {
    if (!document.body) { return; }
    bar = document.createElement('div');
    bar.setAttribute('role', 'dialog');
    bar.setAttribute('aria-label', 'Süti-hozzájárulás');
    bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483000;max-width:780px;margin:0 auto;background:#FFFFFF;color:#14211F;border:1px solid #DCE3E0;border-radius:16px;box-shadow:0 18px 50px rgba(29,39,51,0.14);padding:16px 18px;font-family:Hanken Grotesk,system-ui,Arial,sans-serif;font-size:15px;line-height:1.5;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;';
    bar.innerHTML =
      '<div style="flex:1 1 320px;min-width:240px;">Sütiket használunk. A weboldal működéséhez szükségesek mindig aktívak; a Google Analytics sütijei csak akkor, ha mindent elfogadsz. Részletek az <a href="/adatkezeles.html" style="color:#1F7A6E;">adatkezelési tájékoztatóban</a>.</div>' +
      '<div style="display:flex;gap:8px;flex:0 1 auto;flex-wrap:wrap;">' +
      '<button type="button" id="pmCkDecline" style="font-family:\'Hanken Grotesk\',sans-serif;font-weight:700;cursor:pointer;border:1.5px solid #DCE3E0;background:transparent;color:#14211F;padding:10px 16px;border-radius:999px;font-size:15px;">Csak a kötelezőket fogadom el</button>' +
      '<button type="button" id="pmCkAccept" style="font-family:\'Hanken Grotesk\',sans-serif;font-weight:700;cursor:pointer;border:none;background:#1F7A6E;color:#fff;padding:10px 18px;border-radius:999px;font-size:15px;">Mindent elfogadok</button>' +
      '</div>';
    document.body.appendChild(bar);
    document.getElementById('pmCkAccept').addEventListener('click', function () { apply(true); });
    document.getElementById('pmCkDecline').addEventListener('click', function () { apply(false); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', show);
  } else {
    show();
  }
})();

/* Feladatbank szalag bezárása (X) – minden oldalon */
(function () {
  function initRibbon() {
    try {
      var KEY = 'pm_ribbon_closed';
      var r = document.getElementById('pmRibbon');
      if (!r) return;
      try { if (localStorage.getItem(KEY) === '1') { r.classList.add('pm-hidden'); return; } } catch (e) {}
      var b = r.querySelector('.r-close');
      if (b) b.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        r.classList.add('pm-hidden');
        try { localStorage.setItem(KEY, '1'); } catch (e) {}
      });
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initRibbon);
  else initRibbon();
})();
