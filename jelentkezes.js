/* Jelentkezés 4 lépésben (papaimatek.hu/jelentkezes.html): ki · adatok · hely és szabad időpont · számlázás + feltételek
   A szabad időpontok: GET /api/foglalas?hely=…&osztaly=… ; a beküldés: POST /api/jelentkezes
   Szülő / nagykorú diák → a válaszban kapott Stripe-oldalra megy (foglaló); 18 év alatti diák → a szülő kap e-mailt. */
(function () {
  var form = document.getElementById('jf');
  if (!form) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $all = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var steps = $all('.step', form), dots = $all('#steps li');
  var navRow = $('#navRow'), bBack = $('#bBack'), bNext = $('#bNext'), alertBox = $('#jfAlert');
  var start = Date.now(), lepes = 1, ki = '';
  var SL = { kulcs: '', napok: [], nap: '', ido: '', perc: 0 };

  var SZOVEG = {
    szulo: { cim: 'A szülő adatai', sub: 'Ezeken az elérhetőségeken kereslek majd.', nev: 'Az Ön neve', tel: 'Telefonszáma', email: 'E-mail-címe', osztaly: 'A gyermek osztálya' },
    diak: { cim: 'A te adataid', sub: 'Ezeken az elérhetőségeken kereslek majd.', nev: 'A neved', tel: 'Telefonszámod', email: 'E-mail-címed', osztaly: 'Hányadikos vagy?' }
  };
  var REQ = ' <span class="req">*</span>';
  var NAPROV = ['', 'Hétfő', 'Kedd', 'Szerda', 'Csüt.', 'Péntek', 'Szomb.', 'Vas.'];
  var HELYN = { online: 'online, Google Meeten', papa: 'személyesen, Pápán', ugod: 'személyesen, Ugodon' };
  var TZ = { timeZone: 'Europe/Budapest' };
  var ora = function (iso) { return new Date(iso).toLocaleTimeString('hu-HU', Object.assign({ hour: '2-digit', minute: '2-digit' }, TZ)); };
  var napSz = function (iso) { return new Date(iso).toLocaleDateString('hu-HU', Object.assign({ month: 'long', day: 'numeric', weekday: 'long' }, TZ)); };
  var direkt = function () { return ki === 'szulo' || (ki === 'diak' && form.elements.nagykoru.checked); };
  var helyErtek = function () { return (form.querySelector('input[name=helyszin]:checked') || {}).value || ''; };

  function mutat(n) {
    lepes = n;
    steps.forEach(function (s) { s.hidden = Number(s.dataset.step) !== n; });
    dots.forEach(function (li, i) { li.classList.toggle('on', i + 1 === n); li.classList.toggle('done', i + 1 < n); li.toggleAttribute('aria-current', i + 1 === n); });
    navRow.hidden = n === 1;
    bNext.textContent = n === 4 ? (direkt() ? 'Tovább a fizetéshez (2 000 Ft foglaló)' : 'Foglalás elküldése') : 'Tovább';
    if (n === 4) {
      $('#w_elallas').hidden = !direkt();
      if (!mezo('szamla_nev')) form.elements.szamla_nev.value = direkt() ? mezo('nev') : mezo('szulo_nev');
    }
    if (n === 3 && helyErtek()) betolt();
    alertBox.classList.remove('on');
    var top = $('#steps').getBoundingClientRect().top + window.scrollY - 90;
    if (window.scrollY > top) window.scrollTo({ top: top, behavior: 'smooth' });
    var f = $('.step:not([hidden]) input:not([type=hidden]):not([tabindex="-1"]), .step:not([hidden]) select', form);
    if ((n === 2 || n === 4) && f) setTimeout(function () { f.focus({ preventScroll: true }); }, 50);
  }

  /* 1. lépés: ki jelentkezik */
  $all('.who button').forEach(function (b) {
    b.addEventListener('click', function () {
      ki = b.dataset.ki;
      $all('.who button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      var t = SZOVEG[ki];
      $('#s2cim').textContent = t.cim; $('#s2sub').textContent = t.sub;
      $('#l_nev').innerHTML = t.nev + REQ; $('#l_tel').innerHTML = t.tel + REQ; $('#l_email').innerHTML = t.email + REQ; $('#l_osztaly').innerHTML = t.osztaly + REQ;
      $('#w_diak').hidden = ki !== 'szulo'; $('#w_nagy').hidden = ki !== 'diak'; szuloMezok();
      mutat(2);
    });
  });

  // diákként: 18 év alatt a szülő neve és e-mail-címe kötelező (ő hagyja jóvá a foglalást)
  function szuloMezok() { $('#w_szulo').hidden = !(ki === 'diak' && !$('#f_nagy').checked); }
  $('#f_nagy').addEventListener('change', szuloMezok);

  /* 3. lépés: helyszín → szabad időpontok */
  $all('input[name=helyszin]').forEach(function (r) { r.addEventListener('change', function () { $('#helyErr').style.display = 'none'; betolt(); }); });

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
    diak_nev: function (v) { return v.length >= 2; },
    szulo_nev: function (v) { return v.length >= 2; },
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
  form.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); bNext.click(); } });

  bBack.addEventListener('click', function () { mutat(lepes - 1); });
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
      $('#idoErr').style.display = SL.ido ? 'none' : 'block';
      if (!SL.ido) return;
      mutat(4);
    }
  });

  function kuld() {
    var data = {
      ki: ki, nev: mezo('nev'), telefon: mezo('telefon'), email: mezo('email'), osztaly: Number(mezo('osztaly')),
      helyszin: helyErtek(), kezdes: SL.ido, weboldal: mezo('weboldal'), eltelt_ms: Date.now() - start,
      forras: document.referrer ? document.referrer.slice(0, 200) : '',
      diak_nev: ki === 'szulo' ? mezo('diak_nev') : '', nagykoru: ki === 'diak' && form.elements.nagykoru.checked,
      szulo_nev: mezo('szulo_nev'), szulo_email: mezo('szulo_email'),
      szamla_nev: mezo('szamla_nev'), szamla_irsz: mezo('szamla_irsz'), szamla_varos: mezo('szamla_varos'), szamla_cim: mezo('szamla_cim'),
      aszf: form.elements.aszf.checked, elallas: direkt() && form.elements.elallas.checked
    };
    var gombSz = bNext.textContent;
    bNext.disabled = true; bNext.textContent = 'Küldés…';
    fetch('/api/jelentkezes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (res.j && res.j.foglalt) { var e = new Error(res.j.hiba); e.foglalt = true; throw e; }
        if (!res.ok || !res.j.ok) throw new Error(res.j.hiba || 'hiba');
        try { if (window.gtag) gtag('event', 'generate_lead', { form: 'jelentkezes', ki: ki, osztaly: data.osztaly }); } catch (e) {}
        if (res.j.url) { bNext.textContent = 'Fizetőoldal megnyitása…'; location.href = res.j.url; return; }
        form.style.display = 'none';
        dots.forEach(function (li) { li.classList.remove('on'); li.classList.add('done'); });
        $('#okIdo').innerHTML = 'Az első órád időpontját 24 órára lefoglaltam: <b>' + napSz(data.kezdes) + ', ' + ora(data.kezdes) + '</b> (' + HELYN[data.helyszin] + ').';
        $('#okMeg').textContent = 'A foglalást a szüleid erősítik meg: ' + data.szulo_email + ' címre most küldtem egy e-mailt. Ha 24 órán belül megerősítik és befizetik a 2 000 Ft-os, visszajáró foglalót, az óra végleges.';
        var ok = $('#jfOk'); ok.classList.add('on'); ok.focus();
      })
      .catch(function (err) {
        bNext.disabled = false; bNext.textContent = gombSz;
        if (err && err.foglalt) { SL.kulcs = ''; SL.ido = ''; mutat(3); betolt(); }
        var msg = err && err.message && err.message !== 'hiba' && err.message.length < 200 ? err.message : 'Valami hiba történt a küldés közben.';
        alertBox.innerHTML = msg + (err && err.foglalt ? '' : ' Próbáld újra pár perc múlva, vagy jelentkezz közvetlenül: <a href="tel:+36302165768">+36 30 216 5768</a> · <a href="mailto:papaimatek@gmail.com">papaimatek@gmail.com</a>');
        alertBox.classList.add('on'); alertBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
  }

  /* ?ki=szulo | diak – közvetlen ugrás a 2. lépésre */
  try { var pre = new URLSearchParams(location.search).get('ki'); var b = pre && $('.who button[data-ki="' + pre.replace(/[^a-z]/g, '') + '"]'); if (b) b.click(); } catch (e) {}
})();
