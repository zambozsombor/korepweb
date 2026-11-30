/* Feladatsor-összeállító – papaimatek.hu
   A kiválasztott feladatokat az eredeti OH-feladatlapokból és javítási útmutatókból vágja ki
   (vektoros, változatlan tartalommal), és két PDF-et készít: feladatsor + hozzá illő javítókulcs.
   A kivágási régiókat a feladatsor/regiok.json tartalmazza: [oldal, y_felső, y_alsó] pontban, a lap tetejétől. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var DB = null, tipus = 'F', valasztas = {}, kosar = [];
  var KEY = 'pm_feladatsor_v1';
  var HO = { jan: 'január', feb: 'február', maj: 'május', okt: 'október' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function st(msg, err) { var e = $('st'); e.textContent = msg || ''; e.className = 'st' + (err ? ' err' : ''); }

  // ---------- adatok ----------
  function lap(k) { // k: "F|8_2025_1" vagy "E|2023-maj-k"
    var p = k.split('|'), L = p[0] === 'F' ? DB.F : DB.E;
    for (var i = 0; i < L.length; i++) if (L[i].k === p[1]) return L[i];
    return null;
  }
  function feladat(it) { var l = lap(it.k); if (!l) return null; for (var i = 0; i < l.t.length; i++) if (l.t[i][0] === it.n) return { lap: l, t: l.t[i] }; return null; }
  function forrasSzoveg(it) {
    var x = feladat(it); if (!x) return '';
    var l = x.lap;
    if (it.k[0] === 'F') return l.o + '. évfolyamos felvételi, ' + (l.d || l.ev) + (l.fo > 1 ? ' (pótfelvételi)' : '') + ' – ' + it.n + '. feladat';
    return 'Érettségi, ' + l.ev + '. ' + l.ho + ', ' + (l.sz === 'k' ? 'középszint' : 'emelt szint') + ' – ' + it.n + '. feladat';
  }
  function rovid(it) {
    var x = feladat(it); if (!x) return '';
    var l = x.lap;
    if (it.k[0] === 'F') return l.o + '. évf. ' + l.ev + (l.fo > 1 ? ' pót' : '') + ' · ' + it.n + '.';
    return 'Érettségi ' + l.ev + ' ' + l.ho.split(' ')[0] + ' ' + (l.sz === 'k' ? 'közép' : 'emelt') + ' · ' + it.n + '.';
  }
  function cimke(it) { var x = feladat(it); if (!x) return ''; return it.k[0] === 'F' ? x.t[1] : x.t[1]; }

  function ment() { try { localStorage.setItem(KEY, JSON.stringify({ kosar: kosar, cim: $('cim').value, v: valasztas, t: tipus })); } catch (e) {} }
  function tolt() { try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) { kosar = (s.kosar || []).filter(function (it) { return feladat(it); }); $('cim').value = s.cim || ''; valasztas = s.v || {}; tipus = s.t || 'F'; } } catch (e) {} }

  // ---------- szűrők ----------
  function szurok() {
    var h = '';
    if (tipus === 'F') {
      var o = valasztas.o || '8';
      var lapok = DB.F.filter(function (l) { return String(l.o) === o; }).sort(function (a, b) { return b.ev - a.ev || a.fo - b.fo; });
      if (!lapok.some(function (l) { return l.k === valasztas.fk; })) valasztas.fk = lapok[0] && lapok[0].k;
      h += '<label>Évfolyam<select id="sO">' + ['4', '6', '8'].map(function (x) { return '<option value="' + x + '"' + (x === o ? ' selected' : '') + '>' + x + '. osztályosoknak</option>'; }).join('') + '</select></label>';
      h += '<label style="flex:2">Feladatlap<select id="sL">' + lapok.map(function (l) { return '<option value="' + l.k + '"' + (l.k === valasztas.fk ? ' selected' : '') + '>' + esc((l.d || l.ev) + (l.fo > 1 ? ' – pótfelvételi' : '')) + '</option>'; }).join('') + '</select></label>';
    } else {
      var sz = valasztas.sz || 'k';
      var vs = DB.E.filter(function (l) { return l.sz === sz; }).sort(function (a, b) { return b.ev - a.ev || (a.k < b.k ? -1 : 1); });
      if (!vs.some(function (l) { return l.k === valasztas.ek; })) valasztas.ek = vs[0] && vs[0].k;
      h += '<label>Szint<select id="sS"><option value="k"' + (sz === 'k' ? ' selected' : '') + '>Középszint</option><option value="e"' + (sz === 'e' ? ' selected' : '') + '>Emelt szint</option></select></label>';
      h += '<label style="flex:2">Vizsga<select id="sV">' + vs.map(function (l) { return '<option value="' + l.k + '"' + (l.k === valasztas.ek ? ' selected' : '') + '>' + esc(l.ev + '. ' + l.ho) + '</option>'; }).join('') + '</select></label>';
    }
    $('szurok').innerHTML = h;
    var on = function (id, f) { var e = $(id); if (e) e.onchange = function () { f(e.value); ment(); szurok(); }; };
    on('sO', function (v) { valasztas.o = v; }); on('sL', function (v) { valasztas.fk = v; });
    on('sS', function (v) { valasztas.sz = v; }); on('sV', function (v) { valasztas.ek = v; });
    lista();
  }
  function aktLap() { return tipus === 'F' ? lap('F|' + valasztas.fk) : lap('E|' + valasztas.ek); }
  function benne(k, n) { return kosar.some(function (it) { return it.k === k && it.n === n; }); }
  function lista() {
    var l = aktLap(); if (!l) { $('lista').innerHTML = ''; return; }
    var k = tipus + '|' + l.k;
    $('lista').innerHTML = l.t.map(function (t) {
      var sub = tipus === 'F' ? t[1] : ((t[2] ? t[2] + '. rész' : '') + (t[3] ? ' · ' + t[3] + ' pont' : ''));
      var main = tipus === 'F' ? '' : t[1];
      var inn = benne(k, t[0]);
      return '<li><span class="n">' + t[0] + '.</span><span class="tx">' + (main ? '<span>' + esc(main) + '</span>' : '') + '<small>' + esc(sub) + '</small></span>' +
        '<button class="add' + (inn ? ' in' : '') + '" data-n="' + t[0] + '" title="' + (inn ? 'Kivétel' : 'Hozzáadás') + '">' + (inn ? '✓' : '+') + '</button></li>';
    }).join('');
    Array.prototype.forEach.call($('lista').querySelectorAll('.add'), function (b) {
      b.onclick = function () { var n = +b.dataset.n; if (benne(k, n)) kosar = kosar.filter(function (it) { return !(it.k === k && it.n === n); }); else kosar.push({ k: k, n: n }); ment(); lista(); kosarRajz(); };
    });
  }
  function kosarRajz() {
    $('db').textContent = kosar.length ? '(' + kosar.length + ' feladat)' : '';
    if (!kosar.length) { $('kosar').innerHTML = '<li class="empty">Még nincs kiválasztott feladat. Bal oldalt a + gombbal adhatsz hozzá.</li>'; return; }
    $('kosar').innerHTML = kosar.map(function (it, i) {
      return '<li><span class="n">' + (i + 1) + '.</span><span class="tx"><span>' + esc(rovid(it)) + '</span><small>' + esc(cimke(it)) + '</small></span>' +
        '<span class="ctl"><button data-a="u" data-i="' + i + '" title="Feljebb">↑</button><button data-a="d" data-i="' + i + '" title="Lejjebb">↓</button><button class="x" data-a="x" data-i="' + i + '" title="Törlés">✕</button></span></li>';
    }).join('');
    Array.prototype.forEach.call($('kosar').querySelectorAll('button'), function (b) {
      b.onclick = function () {
        var i = +b.dataset.i, a = b.dataset.a;
        if (a === 'x') kosar.splice(i, 1);
        else { var j = a === 'u' ? i - 1 : i + 1; if (j < 0 || j >= kosar.length) return; var t = kosar[i]; kosar[i] = kosar[j]; kosar[j] = t; }
        ment(); kosarRajz(); lista();
      };
    });
  }

  // ---------- PDF ----------
  var forrasCache = {}, fontCache = null;
  function buf(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error('Nem tölthető le: ' + url); return r.arrayBuffer(); }); }
  function forrasUrl(it, mit) {
    var l = feladat(it).lap, f = mit === 'f' ? l.fl : l.ut;
    return it.k[0] === 'F' ? '/feladatadatbazis/pdf/' + f : '/erettsegi/' + f;
  }
  function forrasPdf(url) {
    if (!forrasCache[url]) forrasCache[url] = buf(url).then(function (b) { return PDFLib.PDFDocument.load(b, { ignoreEncryption: true }); });
    return forrasCache[url];
  }
  function slug(s) { return (s || 'feladatsor').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'feladatsor'; }

  async function keszit(mit) {
    if (!kosar.length) { st('Előbb adj hozzá legalább egy feladatot.', true); return; }
    var gombok = [$('dlF'), $('dlU')]; gombok.forEach(function (b) { b.disabled = true; });
    try {
      var P = PDFLib, doc = await P.PDFDocument.create();
      doc.registerFontkit(window.fontkit);
      if (!fontCache) fontCache = Promise.all([buf('/feladatsor/AlegreyaSans-400.ttf'), buf('/feladatsor/AlegreyaSans-800.ttf')]);
      var fb = await fontCache;
      var fR = await doc.embedFont(fb[0], { subset: true }), fB = await doc.embedFont(fb[1], { subset: true });
      var W = 595.28, H = 841.89, TOP = 50, BOT = 36;
      var cim = $('cim').value.trim() || 'Feladatsor';
      var fej = mit === 'f' ? cim : cim + ' – javítókulcs';
      var kulon = mit === 'f' && $('oOldal').checked, forras = $('oForras').checked;
      var ink = P.rgb(0.114, 0.153, 0.2), muted = P.rgb(0.36, 0.4, 0.45), patina = P.rgb(0.122, 0.435, 0.392);
      var page = null, y = 0;
      function ujLap() {
        page = doc.addPage([W, H]);
        page.drawText(fej, { x: 40, y: H - 30, size: 11, font: fB, color: ink });
        var br = 'PápaiMatek', bw = fB.widthOfTextAtSize(br, 11);
        page.drawText(br, { x: W - 40 - bw, y: H - 30, size: 11, font: fB, color: patina });
        page.drawLine({ start: { x: 40, y: H - 38 }, end: { x: W - 40, y: H - 38 }, thickness: 0.6, color: P.rgb(0.86, 0.88, 0.85) });
        y = H - TOP;
      }
      for (var i = 0; i < kosar.length; i++) {
        var it = kosar[i], x = feladat(it);
        st('Készül… ' + (i + 1) + '/' + kosar.length + '. feladat');
        var regs = mit === 'f' ? (it.k[0] === 'F' ? x.t[2] : x.t[4]) : (it.k[0] === 'F' ? x.t[3] : x.t[5]);
        if (!regs || !regs.length) continue;
        var src = await forrasPdf(forrasUrl(it, mit));
        var darabok = [];
        for (var r = 0; r < regs.length; r++) {
          var sp = src.getPage(regs[r][0] - 1), cb = sp.getCropBox();
          var top = cb.y + cb.height - regs[r][1], bottom = cb.y + cb.height - regs[r][2];
          var emb = await doc.embedPage(sp, { left: cb.x, right: cb.x + cb.width, bottom: bottom, top: top });
          var sc = Math.min(1, W / cb.width);
          darabok.push({ e: emb, w: cb.width * sc, h: (top - bottom) * sc });
        }
        var cimkeH = forras ? 20 : 8;
        if (!page || kulon) ujLap();
        else if (y - cimkeH - Math.min(darabok[0].h, H - TOP - BOT - cimkeH) < BOT) ujLap();
        if (forras) {
          var t1 = (i + 1) + '. feladat', t2 = '  ·  ' + forrasSzoveg(it);
          page.drawText(t1, { x: 40, y: y - 12, size: 11.5, font: fB, color: patina });
          page.drawText(t2, { x: 40 + fB.widthOfTextAtSize(t1, 11.5), y: y - 12, size: 10, font: fR, color: muted });
        }
        y -= cimkeH;
        for (var d = 0; d < darabok.length; d++) {
          var D = darabok[d], h = D.h, w = D.w, hely = H - TOP - BOT - (d === 0 ? cimkeH : 0);
          if (h > hely) { w = w * hely / h; h = hely; }
          if (y - h < BOT) ujLap();
          page.drawPage(D.e, { x: (W - w) / 2, y: y - h, width: w, height: h });
          y -= h + 2;
        }
        y -= 12;
      }
      var lapok = doc.getPages();
      lapok.forEach(function (pg, j) {
        var s = 'papaimatek.hu  ·  ' + (j + 1) + ' / ' + lapok.length, sw = fR.widthOfTextAtSize(s, 9);
        pg.drawText(s, { x: (W - sw) / 2, y: 18, size: 9, font: fR, color: muted });
      });
      doc.setTitle(fej); doc.setAuthor('PápaiMatek – papaimatek.hu'); doc.setCreator('papaimatek.hu feladatsor-összeállító');
      var bytes = await doc.save();
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      a.download = slug(cim) + (mit === 'f' ? '-feladatsor' : '-javitokulcs') + '.pdf';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      st('Kész: ' + a.download + ' (' + lapok.length + ' oldal)');
      try { if (window.gtag) gtag('event', 'feladatsor_letoltes', { tipus: mit, db: kosar.length }); } catch (e) {}
    } catch (e) {
      console.error(e); st('Hiba történt a PDF készítésekor: ' + (e && e.message || e), true);
    } finally { gombok.forEach(function (b) { b.disabled = false; }); }
  }

  // ---------- indulás ----------
  Array.prototype.forEach.call($('tipus').querySelectorAll('button'), function (b) {
    b.onclick = function () { tipus = b.dataset.t; Array.prototype.forEach.call($('tipus').querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); }); ment(); szurok(); };
  });
  $('mind').onclick = function () { var l = aktLap(); if (!l) return; var k = tipus + '|' + l.k; l.t.forEach(function (t) { if (!benne(k, t[0])) kosar.push({ k: k, n: t[0] }); }); ment(); lista(); kosarRajz(); };
  $('urit').onclick = function () { if (!kosar.length) return; kosar = []; ment(); lista(); kosarRajz(); };
  $('cim').oninput = ment;
  $('dlF').onclick = function () { keszit('f'); };
  $('dlU').onclick = function () { keszit('u'); };
  st('Feladatok betöltése…');
  fetch('/feladatsor/regiok.json?v=1').then(function (r) { return r.json(); }).then(function (j) {
    DB = j; tolt();
    Array.prototype.forEach.call($('tipus').querySelectorAll('button'), function (x) { x.classList.toggle('on', x.dataset.t === tipus); });
    szurok(); kosarRajz(); st('');
  }).catch(function () { st('Nem sikerült betölteni a feladatlistát. Frissítsd az oldalt.', true); });
})();
