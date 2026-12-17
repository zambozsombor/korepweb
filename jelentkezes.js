/* Jelentkezés (papaimatek.hu/jelentkezes.html): új vagy visszatérő + ki · adatok · hely és szabad időpont · (új jelentkezőnél) számlázás + feltételek
   Visszatérő: az 1. lépésben e-mail-cím vagy telefonszám alapján megkeressük a meglévő adatlapot (POST /api/jelentkezes {muvelet:'keres'});
   csak találat esetén léphet tovább a helyszín- és időpontválasztásra, az adatokat a szerver az adatlapról veszi.
   A szabad időpontok: GET /api/foglalas?hely=…&osztaly=… ; a beküldés: POST /api/jelentkezes
   Foglaló nincs: a megerősítő linket e-mailben kapja a szülő (18 év alatt) vagy a nagykorú diák. */
(function () {
  var form = document.getElementById('jf');
  if (!form) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $all = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var steps = $all('.step', form), dots = $all('#steps li');
  var navRow = $('#navRow'), bBack = $('#bBack'), bNext = $('#bNext'), alertBox = $('#jfAlert');
  var start = Date.now(), lepes = 1, ki = '', vissza = false, VT = null;
  try {
    if (new URLSearchParams(location.search).get('fizetes') === 'megszakitva') {
      var mt = /(?:^#|&)t=([A-Za-z0-9_-]+)/.exec(location.hash || '');
      history.replaceState(null, '', location.pathname);
      if (mt) fetch('/api/jelentkezes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ muvelet: 'megszakit', t: mt[1] }) }).catch(function () {});
      setTimeout(function () { alertBox.innerHTML = 'A fizetés megszakadt, ezért a foglalás <b>nem jött létre</b>, az időpont felszabadult. Kérlek, foglald le újra – a fizetéssel lesz végleges.'; alertBox.classList.add('on'); }, 0);
    }
  } catch (e) {}
  var SL = { kulcs: '', napok: [], nap: '', ido: '', perc: 0 };

  var SZOVEG = {
    szulo: { cim: 'A szülő adatai', sub: 'Ezeken az elérhetőségeken kereslek majd.', nev: 'Az Ön neve', tel: 'Telefonszáma', email: 'E-mail-címe', osztaly: 'A gyermek osztálya' },
    diak: { cim: 'A te adataid', sub: 'Ezeken az elérhetőségeken kereslek majd.', nev: 'A neved', tel: 'Telefonszámod', email: 'E-mail-címed', osztaly: 'Hányadikos vagy?' }
  };
  var REQ = ' <span class="req">*</span>';
  var NAPROV = ['', 'Hétfő', 'Kedd', 'Szerda', 'Csüt.', 'Péntek', 'Szomb.', 'Vas.'];
  var HELYN = { online: 'online, Google Meeten', papa: 'személyesen, Pápán', ugod: 'személyesen, Ugodon' };
  var TZ = { timeZone: 'Europe/Budapest' };
  var esc = function (x) { return String(x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var ora = function (iso) { return new Date(iso).toLocaleTimeString('hu-HU', Object.assign({ hour: '2-digit', minute: '2-digit' }, TZ)); };
  var napSz = function (iso) { return new Date(iso).toLocaleDateString('hu-HU', Object.assign({ month: 'long', day: 'numeric', weekday: 'long' }, TZ)); };
  // nagykorúnak csak a 11–12. osztályos diák jelölheti magát; különben a szülő adatai kötelezők
  var nagyOk = function () { var o = Number(form.elements.osztaly.value || 0); return form.elements.nagykoru.checked && (o === 11 || o === 12); };
  var norm = function (v) { return String(v || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' '); };
  var sajat = function () { return ki === 'szulo' || (ki === 'diak' && nagyOk()); };
  var utolso = function () { return vissza ? 3 : 4; };
  var azonnal = function () { return !vissza && sajat(); };
  var helyErtek = function () { return (form.querySelector('input[name=helyszin]:checked') || {}).value || ''; };
  // online óra: a Meet-meghívó a diák e-mail-címére megy; szülői jelentkezésnél ezt külön bekérjük; felvétel +500 Ft
  function onlineFrissit() {
    var on = helyErtek() === 'online';
    $('#onlineBox').hidden = !on;
    $('#w_diak_email').hidden = !(on && !vissza && ki === 'szulo');
    $('#onlineCim').textContent = !vissza && ki === 'diak' && mezo('email') ? 'a(z) ' + mezo('email') + ' címedre' : 'a diák e-mail-címére';
    if (!on) form.elements.felvetel.checked = false;
  }

  function mutat(n) {
    lepes = n;
    steps.forEach(function (s) { s.hidden = Number(s.dataset.step) !== n; });
    dots.forEach(function (li, i) { li.classList.toggle('on', i + 1 === n); li.classList.toggle('done', i + 1 < n); li.toggleAttribute('aria-current', i + 1 === n); });
    navRow.hidden = n === 1;
    bNext.textContent = n === utolso() ? (azonnal() ? 'Tovább a fizetéshez' : 'Foglalás elküldése') : 'Tovább';
    // a szülő / nagykorú diák az űrlapon azonnal fizet; kiskorú diáknál a szülő a levélben kapott linken
    $('#w_elallas').hidden = !azonnal(); $('#fizHint').hidden = !azonnal();
    if (n === 4 && !mezo('szamla_nev')) form.elements.szamla_nev.value = sajat() ? mezo('nev') : mezo('szulo_nev');
    if (n === 3) onlineFrissit();
    if (n === 3 && helyErtek()) betolt();
    alertBox.classList.remove('on');
    var top = $('#steps').getBoundingClientRect().top + window.scrollY - 90;
    if (window.scrollY > top) window.scrollTo({ top: top, behavior: 'smooth' });
    var f = $('.step:not([hidden]) input:not([type=hidden]):not([tabindex="-1"]), .step:not([hidden]) select', form);
    if ((n === 2 || n === 4) && f) setTimeout(function () { f.focus({ preventScroll: true }); }, 50);
  }

  /* 1. lépés: új vagy visszatérő, majd ki jelentkezik */
  function tipus(v) {
    vissza = v === 'vissza';
    $all('.tipus button').forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.tipus === v)); });
    $('#dot4').hidden = vissza;
    $('#s3cim').textContent = vissza ? 'Hol és mikor legyen az óra?' : 'Hol és mikor legyen az első óra?';
    $('#w_ki').hidden = vissza; $('#w_vissza').hidden = !vissza;
    var w = vissza ? $('#w_vissza') : $('#w_ki');
    setTimeout(function () { w.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); if (vissza) $('#f_azon').focus({ preventScroll: true }); }, 30);
  }
  $all('.tipus button').forEach(function (b) { b.addEventListener('click', function () { tipus(b.dataset.tipus); }); });
  $all('.who button[data-ki]').forEach(function (b) {
    b.addEventListener('click', function () {
      ki = b.dataset.ki;
      $all('.who button[data-ki]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      var t = SZOVEG[ki];
      $('#s2cim').textContent = t.cim; $('#s2sub').textContent = t.sub;
      $('#l_nev').innerHTML = t.nev + REQ; $('#l_tel').innerHTML = t.tel + REQ; $('#l_email').innerHTML = t.email + REQ; $('#l_osztaly').innerHTML = t.osztaly + REQ;
      $('#w_diak').hidden = ki !== 'szulo'; $('#w_nagy').hidden = ki !== 'diak'; szuloMezok();
      mutat(2);
    });
  });

  /* visszatérő: keresés a meglévő diákok között */
  function vUzen(t, hiba) { var m = $('#vMsg'); m.innerHTML = t; m.hidden = !t; m.style.color = hiba ? '#B4412F' : ''; }
  ['#f_azon', '#f_vnev'].forEach(function (s) { $(s).addEventListener('input', function () { VT = null; $(s).closest('.fld').classList.remove('invalid'); }); });
  $('#bKeres').addEventListener('click', function () {
    var azon = $('#f_azon').value.trim(), nev = $('#f_vnev').value.trim();
    var jo = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(azon) || azon.replace(/\D/g, '').length >= 8;
    $('#w_azon').classList.toggle('invalid', !jo);
    if (!jo) return $('#f_azon').focus();
    if (!$('#w_vnev').hidden && nev.length < 2) { $('#w_vnev').classList.add('invalid'); return $('#f_vnev').focus(); }
    var b = $('#bKeres'); b.disabled = true; b.textContent = 'Keresés…'; vUzen('');
    fetch('/api/jelentkezes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ muvelet: 'keres', azonosito: azon, diak_nev: nev, weboldal: mezo('weboldal') }) })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (j) {
        b.disabled = false; b.textContent = 'Keresés';
        if (!j || !j.ok) return vUzen(esc((j && j.hiba) || 'A keresés most nem sikerült. Próbáld újra pár perc múlva.'), true);
        if (!j.talalt) return vUzen('Ezzel az elérhetőséggel nem találtalak a diákjaim között. Próbáld a másikkal (például a szülő e-mail-címével vagy telefonszámával). Ha még nem jártál nálam órán, válaszd fent az <b>„Először jelentkezem”</b> lehetőséget.', true);
        if (j.tobb) { $('#w_vnev').hidden = false; $('#f_vnev').focus(); return vUzen('Ehhez az elérhetőséghez több diák is tartozik: add meg a diák teljes nevét, és keress újra.', true); }
        if (j.nincs_cim) return vUzen('Megtaláltalak, de a nyilvántartásban nincs szülői e-mail-cím, amelyre a megerősítést küldhetném. Kérlek, hívj (<a href="tel:+36302165768">+36 30 216 5768</a>) vagy írj (<a href="mailto:papaimatek@gmail.com">papaimatek@gmail.com</a>).', true);
        VT = { azonosito: azon, diak_nev: nev, cimzett: j.cimzett, szulo: !!j.szulo };
        form.elements.osztaly.value = String(j.osztaly);
        ki = j.szulo ? 'szulo' : 'diak';
        vUzen('Megtaláltalak! A megerősítő e-mailt a(z) <b>' + esc(j.cimzett) + '</b> címre küldöm.');
        setTimeout(function () { mutat(3); }, 700);
      })
      .catch(function () { b.disabled = false; b.textContent = 'Keresés'; vUzen('A keresés most nem sikerült. Próbáld újra pár perc múlva.', true); });
  });

  // diákként: 18 év alatt a szülő neve és e-mail-címe kötelező (ő hagyja jóvá a foglalást)
  function szuloMezok() {
    var o = Number(form.elements.osztaly.value || 0), pip = $('#f_nagy').checked;
    var nincsSzulo = pip && (!o || o === 11 || o === 12);
    $('#w_szulo').hidden = !(ki === 'diak' && !nincsSzulo);
    var h = $('#nagyHint'); if (h) h.hidden = !(ki === 'diak' && pip && o && o < 11);
  }
  $('#f_nagy').addEventListener('change', szuloMezok);
  form.elements.osztaly.addEventListener('change', szuloMezok);

  /* 3. lépés: helyszín → szabad időpontok */
  $all('input[name=helyszin]').forEach(function (r) { r.addEventListener('change', function () { $('#helyErr').style.display = 'none'; onlineFrissit(); betolt(); }); });

  function betolt() {
    var hely = helyErtek(), osztaly = mezo('osztaly');
    if (!hely || !osztaly) return;
    var kulcs = hely + '|' + osztaly;
    if (kulcs === SL.kulcs && SL.napok.length) return rajzol();
    SL.kulcs = kulcs; SL.ido = ''; SL.nap = '';
    $('#slotBox').hidden = true; uzen('Szabad időpontok betöltése…');
    fetch('/api/foglalas?hely=' + encodeURIComponent(hely) + '&osztaly=' + encodeURIComponent(osztaly))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (SL.kulcs !== kulcs) return;
        if (!j || !j.ok) throw new Error();
        SL.napok = j.napok || []; SL.perc = j.perc;
        if (!SL.napok.length) { SL.kulcs = ''; return uzen('Ezen a helyszínen a következő 3 hétben nincs szabad időpont. Válassz másik helyszínt, vagy hívj: +36 30 216 5768.'); }
        uzen(''); SL.nap = SL.napok[0].datum; rajzol();
      })
      .catch(function () { SL.kulcs = ''; uzen('Nem sikerült betölteni az időpontokat. Próbáld újra pár perc múlva.'); });
  }
  function uzen(t) { var m = $('#slotMsg'); m.textContent = t; m.hidden = !t; }
  function rajzol() {
    $('#slotBox').hidden = false;
    $('#percInfo').textContent = '· ' + SL.perc + ' perces óra';
    var ns = $('#napsor'); ns.innerHTML = '';
    SL.napok.forEach(function (n) {
      var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab');
      var d = new Date(n.idok[0]);
      b.innerHTML = NAPROV[n.nap] + '<small>' + d.toLocaleDateString('hu-HU', Object.assign({ month: 'short', day: 'numeric' }, TZ)) + '</small>';
      b.setAttribute('aria-selected', String(n.datum === SL.nap));
      b.onclick = function () { SL.nap = n.datum; rajzol(); };
      ns.appendChild(b);
    });
    var nap = SL.napok.filter(function (n) { return n.datum === SL.nap; })[0] || SL.napok[0];
    var ik = $('#idok'); ik.innerHTML = '';
    nap.idok.forEach(function (iso) {
      var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'option');
      b.textContent = ora(iso); b.setAttribute('aria-selected', String(iso === SL.ido));
      b.onclick = function () { SL.ido = iso; $('#idoErr').style.display = 'none'; rajzol(); };
      ik.appendChild(b);
    });
    var v = $('#valasztott');
    v.hidden = !SL.ido;
    if (SL.ido) v.innerHTML = 'Választott időpont: <b>' + napSz(SL.ido) + ', ' + ora(SL.ido) + '</b> (' + SL.perc + ' perc)';
  }

  /* ellenőrzés */
  var SZABALY = {
    nev: function (v) { return v.length >= 2; },
    telefon: function (v) { return v.replace(/\D/g, '').length >= 8; },
    email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); },
    osztaly: function (v) { return !!v; },
    diak_nev: function (v) { return v.length >= 2 && norm(v) !== norm(mezo('nev')); },
    szulo_nev: function (v) { return v.length >= 2 && norm(v) !== norm(mezo('nev')); },
    diak_email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.toLowerCase() !== mezo('email').toLowerCase(); },
    szulo_email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.toLowerCase() !== mezo('email').toLowerCase(); },
    szamla_nev: function (v) { return v.length >= 2; },
    szamla_irsz: function (v) { return /^\d{4}$/.test(v); },
    szamla_varos: function (v) { return v.length >= 2; },
    szamla_cim: function (v) { return v.length >= 3; },
    aszf: function () { return form.elements.aszf.checked; },
    elallas: function () { return form.elements.elallas.checked; }
  };
  function mezo(name) { return String(form.elements[name].value || '').trim(); }
  function ellenoriz(fld) { var k = fld.dataset.req, good = SZABALY[k](mezo(k)); fld.classList.toggle('invalid', !good); return good; }
  // csak az adott lépés látható mezőit ellenőrizzük
  function lepesMezoi(n) { return $all('.step[data-step="' + n + '"] [data-req]').filter(function (f) { return !f.closest('[hidden]'); }); }
  $all('[data-req]').forEach(function (fld) {
    var h = function () { if (fld.classList.contains('invalid')) ellenoriz(fld); };
    fld.addEventListener('input', h); fld.addEventListener('change', h);
  });
  form.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); (lepes === 1 && vissza ? $('#bKeres') : bNext).click(); } });

  bBack.addEventListener('click', function () { mutat(vissza && lepes === 3 ? 1 : lepes - 1); });
  bNext.addEventListener('click', function () {
    if (lepes === 2 || lepes === 4) {
      var bad = lepesMezoi(lepes).filter(function (f) { return !ellenoriz(f); });
      if (bad.length) { $('input,select', bad[0]).focus(); return; }
      if (lepes === 2) return mutat(3);
      return kuld();
    }
    if (lepes === 3) {
      var hely = helyErtek();
      $('#helyErr').style.display = hely ? 'none' : 'block';
      if (!hely) { $('#hely').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      var dm = $('#w_diak_email');
      if (!dm.hidden && !ellenoriz(dm)) { $('input', dm).focus(); return; }
      $('#idoErr').style.display = SL.ido ? 'none' : 'block';
      if (!SL.ido) return;
      if (vissza) { if (!VT) return mutat(1); return kuld(); }
      mutat(4);
    }
  });

  function kuld() {
    var data = vissza ? {
      visszatero: true, azonosito: VT.azonosito, diak_nev: VT.diak_nev, osztaly: Number(mezo('osztaly')),
      helyszin: helyErtek(), kezdes: SL.ido, weboldal: mezo('weboldal'), eltelt_ms: Date.now() - start,
      forras: document.referrer ? document.referrer.slice(0, 200) : '', felvetel: helyErtek() === 'online' && form.elements.felvetel.checked
    } : {
      ki: ki, visszatero: vissza, nev: mezo('nev'), telefon: vissza ? '' : mezo('telefon'), email: mezo('email'), osztaly: Number(mezo('osztaly')),
      helyszin: helyErtek(), kezdes: SL.ido, weboldal: mezo('weboldal'), eltelt_ms: Date.now() - start,
      forras: document.referrer ? document.referrer.slice(0, 200) : '',
      diak_nev: ki === 'szulo' ? mezo('diak_nev') : '', nagykoru: ki === 'diak' && nagyOk(),
      szulo_nev: mezo('szulo_nev'), szulo_email: mezo('szulo_email'),
      szamla_nev: vissza ? '' : mezo('szamla_nev'), szamla_irsz: vissza ? '' : mezo('szamla_irsz'), szamla_varos: vissza ? '' : mezo('szamla_varos'), szamla_cim: vissza ? '' : mezo('szamla_cim'),
      aszf: !vissza && form.elements.aszf.checked, elallas: azonnal() && form.elements.elallas.checked,
      diak_email: helyErtek() === 'online' && ki === 'szulo' ? mezo('diak_email') : '', felvetel: helyErtek() === 'online' && form.elements.felvetel.checked
    };
    var gombSz = bNext.textContent;
    bNext.disabled = true; bNext.textContent = 'Küldés…';
    fetch('/api/jelentkezes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (res.j && res.j.foglalt) { var e = new Error(res.j.hiba); e.foglalt = true; throw e; }
        if (res.j && res.j.mezo) { var ev = new Error(res.j.hiba); ev.mezo = res.j.mezo; throw ev; }
        if (!res.ok || !res.j.ok) throw new Error(res.j.hiba || 'hiba');
        if (res.j.fizetes_url) {
          try { if (window.gtag) gtag('event', 'begin_checkout', { form: 'jelentkezes', osztaly: data.osztaly }); } catch (e) {}
          bNext.textContent = 'Átirányítás a fizetéshez…';
          location.href = res.j.fizetes_url;
          return;
        }
        try { if (window.gtag) gtag('event', 'generate_lead', { form: 'jelentkezes', ki: ki, osztaly: data.osztaly, visszatero: vissza }); } catch (e) {}
        form.style.display = 'none';
        dots.forEach(function (li) { li.classList.remove('on'); li.classList.add('done'); });
        var cim = res.j.cimzett || data.email;
        $('#okIdo').innerHTML = (ki === 'szulo' ? 'Az óra' : (vissza ? 'Az órád' : 'Az első órád')) + ' időpontját 24 órára lefoglaltam: <b>' + napSz(data.kezdes) + ', ' + ora(data.kezdes) + '</b> (' + HELYN[data.helyszin] + ').' + (data.helyszin === 'online' ? ' Az óra Google Meet-meghívóját a diák e-mail-címére küldöm, legkésőbb az óra előtti napon.' : '');
        $('#okMeg').innerHTML = vissza
          ? 'Most küldtem egy megerősítő e-mailt a(z) <b>' + esc(cim) + '</b> címre. ' + (res.j.szulo ? 'A foglalás akkor végleges, ha a szülő 24 órán belül megerősíti, és online kifizeti az óra díját.' : 'Kattints 24 órán belül a benne lévő gombra, fizesd ki online az óra díját, és az óra végleges.') + ' Ha nem találod, nézd meg a Spam / Promóciók mappát is.'
          : ki === 'diak' && !data.nagykoru
          ? 'A foglalást a szüleid erősítik meg: a(z) <b>' + esc(cim) + '</b> címre most küldtem egy e-mailt. Ha 24 órán belül megerősítik, és online kifizetik az óra díját, az óra végleges.'
          : 'Most küldtem egy megerősítő e-mailt a(z) <b>' + esc(cim) + '</b> címre. ' + (ki === 'szulo' ? 'Kérem, 24 órán belül kattintson a benne lévő gombra, és fizesse ki online az óra díját – ezzel az óra végleges. Ha nem találja, nézze meg a Spam / Promóciók mappát is.' : 'Kattints 24 órán belül a benne lévő gombra, és fizesd ki online az óra díját – ezzel az óra végleges. Ha nem találod, nézd meg a Spam / Promóciók mappát is.');
        var ok = $('#jfOk'); ok.classList.add('on'); ok.focus();
      })
      .catch(function (err) {
        bNext.disabled = false; bNext.textContent = gombSz;
        if (err && err.foglalt) { SL.kulcs = ''; SL.ido = ''; mutat(3); betolt(); }
        // adat-ellenőrzési hiba (e-mail-cím / számlázási cím): vissza a hibás mezőhöz, csak az üzenet látszik
        if (err && err.mezo) mutat(err.mezo === 'szamla' ? 4 : (err.mezo === 'diak_email' ? 3 : 2));
        var msg = err && err.message && err.message !== 'hiba' && err.message.length < 320 ? esc(err.message) : 'Valami hiba történt a küldés közben.';
        alertBox.innerHTML = msg + (err && (err.foglalt || err.mezo) ? '' : ' Próbáld újra pár perc múlva, vagy jelentkezz közvetlenül: <a href="tel:+36302165768">+36 30 216 5768</a> · <a href="mailto:papaimatek@gmail.com">papaimatek@gmail.com</a>');
        alertBox.classList.add('on'); alertBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
  }

  /* ?ki=szulo | diak – közvetlen ugrás a 2. lépésre */
  try {
    var qs = new URLSearchParams(location.search), pt = qs.get('tipus'), pre = qs.get('ki');
    if (pt === 'vissza' || pt === 'uj') tipus(pt);
    var b = pre && $('.who button[data-ki="' + pre.replace(/[^a-z]/g, '') + '"]');
    if (b) { if (!pt) tipus('uj'); b.click(); }
  } catch (e) {}
})();
