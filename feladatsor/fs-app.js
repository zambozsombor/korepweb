/* Feladatlap-összeállító – papaimatek.hu
   A kiválasztott feladatokat az eredeti OH-feladatlapokból és javítási útmutatókból vágja ki
   (vektoros, változatlan tartalommal), és két PDF-et készít: feladatlap + hozzá illő javítókulcs.
   Régiók: feladatsor/adat/*.json – [oldal, y_felső, y_alsó] pontban, a lap tetejétől. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var V = '5';
  var F = null, E = {}, TEMAK = {}, TARGY = [], tipus = 'F', valasztas = {}, kosar = [];
  var KEY = 'pm_feladatsor_v2';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function st(msg, err) { var e = $('st'); e.textContent = msg || ''; e.className = 'st' + (err ? ' err' : ''); }
  function json(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function targyNev(d) { for (var i = 0; i < TARGY.length; i++) if (TARGY[i].d === d) return TARGY[i].nev; return d; }
  var betoltes = {};
  function targyTolt(d) {
    if (E[d]) return Promise.resolve(E[d]);
    if (!betoltes[d]) betoltes[d] = json('/feladatsor/adat/' + d + '.json?v=' + V).then(function (j) { E[d] = j.E; TEMAK[d] = j.temak || []; return j.E; });
    return betoltes[d];
  }

  // ---------- adatok ----------
  // tétel: {k: "F|8_2025_1" | "E:bio|2026-okt-k", n: feladat-azonosító}
  function lap(k) {
    var p = k.split('|'), L = p[0] === 'F' ? F : E[p[0].slice(2)];
    if (!L) return null;
    for (var i = 0; i < L.length; i++) if (L[i].k === p[1]) return L[i];
    return null;
  }
  function feladat(it) { var l = lap(it.k); if (!l) return null; for (var i = 0; i < l.t.length; i++) if (l.t[i][0] === it.n) return { lap: l, t: l.t[i] }; return null; }
  function felv(it) { return it.k[0] === 'F'; }
  function targy(it) { return it.k.split('|')[0].slice(2); }
  function labOf(t, l) {
    var lb = String(t[1]).replace(/\.$/, '');
    if (l && t[3] && l.t.some(function (u) { return u !== t && String(u[1]) === String(t[1]); })) lb = t[3] + '. rész ' + lb;
    return lb;
  }
  function forrasSzoveg(it) {
    var x = feladat(it); if (!x) return '';
    var l = x.lap;
    if (felv(it)) return l.o + '. évfolyamos felvételi, ' + (l.d || l.ev) + (l.fo > 1 ? ' (pótfelvételi)' : '') + ' – ' + it.n + '. feladat';
    return targyNev(targy(it)) + ' érettségi, ' + l.ev + '. ' + l.ho.replace(/\s*\(.*\)$/, '') + ', ' + (l.sz === 'k' ? 'középszint' : 'emelt szint') + ' – ' + labOf(x.t, l) + '. feladat';
  }
  function rovid(it) {
    var x = feladat(it); if (!x) return '';
    var l = x.lap;
    if (felv(it)) return l.ev + (l.fo > 1 ? ' pót' : '') + ' · ' + it.n + '. feladat';
    return l.ev + ' ' + l.ho.split(' ')[0] + ' · ' + (l.sz === 'k' ? 'közép' : 'emelt') + ' · ' + labOf(x.t, l) + '. feladat';
  }
  function jelOf(it) { var x = feladat(it); if (!x) return ''; return felv(it) ? jelF(x.lap.o) : jel(targy(it)); }
  function cimke(it) { var x = feladat(it); if (!x) return ''; return felv(it) ? x.t[1] : x.t[2]; }

  function ment() { try { localStorage.setItem(KEY, JSON.stringify({ kosar: kosar, cim: $('cim').value, v: valasztas, t: tipus, oo: $('oOldal').checked, of: $('oForras').checked })); } catch (e) {} }
  function mentettOlvas() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (!s) { // régi (v1) lista átvétele
      try {
        var o = JSON.parse(localStorage.getItem('pm_feladatsor_v1') || 'null');
        if (o) s = { kosar: (o.kosar || []).map(function (it) { return it.k[0] === 'E' ? { k: 'E:mat|' + it.k.slice(2), n: it.k.slice(2) + '-' + it.n } : it; }), cim: o.cim, v: {}, t: 'F' };
      } catch (e) {}
    }
    return s;
  }

  // ---------- szűrők ----------
  var JEL = { mat: ['Ma', '#1F6F64'], magy: ['Mg', '#B5523B'], tori: ['Tö', '#8A5A2B'], ang: ['An', '#3975D7'], nem: ['Né', '#5B5F97'],
    bio: ['Bi', '#4E8F3A'], kem: ['Ké', '#8E44AD'], fiz: ['Fi', '#B7791F'], foldr: ['Fö', '#2B8FA6'] };
  function jel(d, cim) { var j = JEL[d] || [d.slice(0, 2), '#555']; return '<i class="bd" style="background:' + j[1] + '" title="' + esc(cim || targyNev(d)) + '">' + j[0] + '</i>'; }
  function jelF(o) { return '<i class="bd" style="background:#0E8F7E" title="' + o + '. évfolyamos felvételi">F' + o + '</i>'; }
  function opt(v, txt, sel) { return '<option value="' + esc(v) + '"' + (sel ? ' selected' : '') + '>' + esc(txt) + '</option>'; }
  function hoRov(ho) { return String(ho).replace(/\s*\(.*\)$/, ''); }
  function felvTemak(o) {
    var c = {}; F.forEach(function (l) { if (String(l.o) === o) l.t.forEach(function (t) { if (t[1]) c[t[1]] = 1; }); });
    return Object.keys(c).sort(function (a, b) { return a.localeCompare(b, 'hu'); });
  }
  var limit = 60;
  function szurok() {
    var h = '', mod = valasztas.mod || 'sor';
    Array.prototype.forEach.call($('mod').querySelectorAll('button'), function (x) { x.classList.toggle('on', x.dataset.m === mod); });
    if (tipus === 'F') {
      var o = valasztas.o || '8';
      h += '<label class="w0">Évfolyam<select id="sO">' + ['4', '6', '8'].map(function (x) { return opt(x, x + '. osztály', x === o); }).join('') + '</select></label>';
      if (mod === 'tema') {
        var tl = felvTemak(o); if (tl.indexOf(valasztas.ft) < 0) valasztas.ft = tl[0];
        h += '<label class="w2">Téma<select id="sFT">' + tl.map(function (x) { return opt(x, x, x === valasztas.ft); }).join('') + '</select></label>';
      } else {
        var lapok = F.filter(function (l) { return String(l.o) === o; }).sort(function (a, b) { return b.ev - a.ev || a.fo - b.fo; });
        if (!lapok.some(function (l) { return l.k === valasztas.fk; })) valasztas.fk = lapok[0] && lapok[0].k;
        h += '<label class="w2">Feladatlap<select id="sL">' + lapok.map(function (l) { return opt(l.k, (l.d || l.ev) + (l.fo > 1 ? ' – pót' : ''), l.k === valasztas.fk); }).join('') + '</select></label>';
      }
      $('szurok').innerHTML = h; kot(); lista(); return;
    }
    var d = valasztas.d || 'mat';
    h += '<label class="w0">Tárgy<span class="dd"><button type="button" class="ddb" id="ddB" aria-haspopup="listbox" aria-label="Tantárgy: ' + esc(targyNev(d)) + '">' + jel(d) + '<span class="chev">▾</span></button>' +
      '<ul class="ddl" id="ddL" role="listbox" hidden>' + TARGY.map(function (x) { return '<li role="option" data-d="' + x.d + '"' + (x.d === d ? ' class="on"' : '') + '>' + jel(x.d) + '<span>' + esc(x.nev) + '</span></li>'; }).join('') + '</ul></span></label>';
    var sz = valasztas.sz || 'k';
    h += '<label class="w1">Szint<select id="sS">' + opt('k', 'Közép', sz === 'k') + opt('e', 'Emelt', sz === 'e') + '</select></label>';
    if (!E[d]) {
      $('szurok').innerHTML = h + '<label class="w2">' + (mod === 'tema' ? 'Téma' : 'Vizsga') + '<select disabled><option>Betöltés…</option></select></label>'; kot();
      $('lista').innerHTML = '<li class="empty">Betöltés…</li>';
      targyTolt(d).then(szurok, function () { $('lista').innerHTML = '<li class="empty">Nem sikerült betölteni. Frissítsd az oldalt.</li>'; });
      return;
    }
    if (mod === 'tema') {
      var tm = TEMAK[d] || [], et = (valasztas.et || {})[d];
      if (!tm.some(function (x) { return x[0] === et; })) et = tm[0] && tm[0][0];
      valasztas.et = valasztas.et || {}; valasztas.et[d] = et;
      h += '<label class="w2">Téma<select id="sET">' + tm.map(function (x) { return opt(x[0], x[1], x[0] === et); }).join('') + '</select></label>';
      // altémák (és feladattípusok) az adott téma + szint feladataiból, darabszámmal
      var cA = {}, cT = {}, osz = 0;
      E[d].forEach(function (l) { if (l.sz !== sz) return; l.t.forEach(function (t) { if ((t[7] || []).indexOf(et) < 0) return; osz++; (t[8] || []).forEach(function (a) { cA[a] = (cA[a] || 0) + 1; }); (t[9] || []).forEach(function (a) { cT[a] = (cT[a] || 0) + 1; }); }); });
      var kA = Object.keys(cA).sort(function (a, b) { return a.localeCompare(b, 'hu'); }), kT = Object.keys(cT).sort(function (a, b) { return a.localeCompare(b, 'hu'); });
      valasztas.ea = valasztas.ea || {};
      var ea = valasztas.ea[d] || '';
      if (ea && !cA[ea.slice(2)] && !cT[ea.slice(2)]) ea = '';
      valasztas.ea[d] = ea;
      if (kA.length || kT.length) {
        h += '<label class="w2">Altéma<select id="sEA">' + opt('', 'Összes altéma (' + osz + ')', !ea) +
          (kA.length ? '<optgroup label="Altéma">' + kA.map(function (a) { return opt('a:' + a, a + ' (' + cA[a] + ')', ea === 'a:' + a); }).join('') + '</optgroup>' : '') +
          (kT.length ? '<optgroup label="Feladattípus">' + kT.map(function (a) { return opt('t:' + a, a + ' (' + cT[a] + ')', ea === 't:' + a); }).join('') + '</optgroup>' : '') + '</select></label>';
      }
    } else {
      var vs = E[d].filter(function (l) { return l.sz === sz; }).sort(function (a, b) { return b.ev - a.ev || (a.k < b.k ? 1 : -1); });
      if (!vs.some(function (l) { return l.k === valasztas.ek; })) valasztas.ek = vs[0] && vs[0].k;
      h += '<label class="w2">Vizsga<select id="sV">' + vs.map(function (l) { return opt(l.k, l.ev + '. ' + hoRov(l.ho), l.k === valasztas.ek); }).join('') + '</select></label>';
    }
    $('szurok').innerHTML = h; kot(); lista();
  }
  function kot() {
    var on = function (id, f) { var e = $(id); if (e) e.onchange = function () { f(e.value); limit = 60; ment(); szurok(); }; };
    on('sO', function (v) { valasztas.o = v; }); on('sL', function (v) { valasztas.fk = v; }); on('sFT', function (v) { valasztas.ft = v; });
    on('sS', function (v) { valasztas.sz = v; valasztas.ek = null; if (valasztas.ea) valasztas.ea[valasztas.d || 'mat'] = ''; }); on('sV', function (v) { valasztas.ek = v; });
    on('sET', function (v) { valasztas.et = valasztas.et || {}; valasztas.et[valasztas.d || 'mat'] = v; if (valasztas.ea) valasztas.ea[valasztas.d || 'mat'] = ''; });
    on('sEA', function (v) { valasztas.ea = valasztas.ea || {}; valasztas.ea[valasztas.d || 'mat'] = v; });
    var b = $('ddB'), L = $('ddL');
    if (b) {
      b.onclick = function (e) { e.stopPropagation(); L.hidden = !L.hidden; };
      Array.prototype.forEach.call(L.querySelectorAll('li'), function (li) {
        li.onclick = function () { valasztas.d = li.dataset.d; valasztas.ek = null; limit = 60; L.hidden = true; ment(); szurok(); };
      });
    }
  }
  document.addEventListener('click', function (e) { var L = $('ddL'); if (L && !L.hidden && !L.contains(e.target)) L.hidden = true; });
  document.addEventListener('keydown', function (e) { var L = $('ddL'); if (e.key === 'Escape' && L) L.hidden = true; });
  function benne(k, n) { return kosar.some(function (it) { return it.k === k && it.n === n; }); }
  // az aktuális lista sorai: [{k, t, l}]
  function sorok() {
    var mod = valasztas.mod || 'sor', R = [];
    if (tipus === 'F') {
      if (mod === 'tema') {
        var o = valasztas.o || '8';
        F.filter(function (l) { return String(l.o) === o; }).sort(function (a, b) { return b.ev - a.ev || a.fo - b.fo; }).forEach(function (l) {
          l.t.forEach(function (t) { if (t[1] === valasztas.ft) R.push({ k: 'F|' + l.k, t: t, l: l }); });
        });
      } else { var l = lap('F|' + valasztas.fk); if (l) l.t.forEach(function (t) { R.push({ k: 'F|' + l.k, t: t, l: l }); }); }
      return R;
    }
    var d = valasztas.d || 'mat'; if (!E[d]) return R;
    if (mod === 'tema') {
      var sz = valasztas.sz || 'k', et = (valasztas.et || {})[d], ea = (valasztas.ea || {})[d] || '';
      var eaT = ea.slice(0, 1), eaV = ea.slice(2);
      E[d].filter(function (l) { return l.sz === sz; }).sort(function (a, b) { return b.ev - a.ev || (a.k < b.k ? 1 : -1); }).forEach(function (l) {
        l.t.forEach(function (t) {
          if ((t[7] || []).indexOf(et) < 0) return;
          if (ea && ((eaT === 'a' ? t[8] : t[9]) || []).indexOf(eaV) < 0) return;
          R.push({ k: 'E:' + d + '|' + l.k, t: t, l: l });
        });
      });
    } else { var l2 = lap('E:' + d + '|' + valasztas.ek); if (l2) l2.t.forEach(function (t) { R.push({ k: 'E:' + d + '|' + l2.k, t: t, l: l2 }); }); }
    return R;
  }
  var aktSorok = [];
  function lista() {
    var mod = valasztas.mod || 'sor', R = sorok(); aktSorok = R;
    var F_ = tipus === 'F';
    $('mind').textContent = mod === 'tema' ? 'A listázott feladatok hozzáadása' : 'Az összes feladat hozzáadása';
    $('talalat').textContent = mod === 'tema' ? R.length + ' feladat' + (((valasztas.ea || {})[valasztas.d || 'mat']) && tipus === 'E' ? ' ebben az altémában' : ' ebben a témában') : '';
    if (!R.length) { $('lista').innerHTML = '<li class="empty">' + (mod === 'tema' ? 'Ebben a témában ezen a szinten nincs feladat.' : 'Nincs ilyen feladatsor.') + '</li>'; return; }
    var lat = mod === 'tema' ? R.slice(0, limit) : R;
    $('lista').innerHTML = lat.map(function (r, i) {
      var t = r.t, l = r.l, nincs = !(t[F_ ? 2 : 5] || []).length, num, main, sub;
      if (F_) {
        num = t[0] + '.';
        if (mod === 'tema') { main = (l.d || l.ev) + (l.fo > 1 ? ' (pót)' : ''); sub = t[0] + '. feladat'; }
        else { main = ''; sub = t[1]; }
      } else {
        num = esc(String(t[1])); main = t[2];
        sub = (mod === 'tema' ? l.ev + '. ' + hoRov(l.ho) + ' · ' : '') + (t[3] ? t[3] + '. rész' : '') + (t[4] ? (t[3] ? ' · ' : '') + t[4] + ' pont' : '');
      }
      if (!(t[F_ ? 3 : 6] || []).length) sub += (sub ? ' · ' : '') + 'javítókulcs nem érhető el';
      var inn = benne(r.k, t[0]);
      return '<li><span class="n">' + num + '</span><span class="tx">' + (main ? '<span>' + esc(main) + '</span>' : '') + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' +
        (nincs ? '<small class="muted">nem elérhető</small>' : '<button class="add' + (inn ? ' in' : '') + '" data-i="' + i + '" title="' + (inn ? 'Kivétel' : 'Hozzáadás') + '">' + (inn ? '✓' : '+') + '</button>') + '</li>';
    }).join('') + (lat.length < R.length ? '<li class="tovabb"><button class="mini" id="tovabb">Továbbiak mutatása (még ' + (R.length - lat.length) + ')</button></li>' : '');
    Array.prototype.forEach.call($('lista').querySelectorAll('.add'), function (b) {
      b.onclick = function () { var r = lat[+b.dataset.i], n = r.t[0]; if (benne(r.k, n)) kosar = kosar.filter(function (it) { return !(it.k === r.k && it.n === n); }); else kosar.push({ k: r.k, n: n }); ment(); lista(); kosarRajz(); };
    });
    if ($('tovabb')) $('tovabb').onclick = function () { limit += 60; lista(); };
  }
  var sajatLatszik = false;
  function mbar() {
    var m = $('mbar'); if (!m) return;
    $('mbT').innerHTML = kosar.length + ' feladat<small>Saját feladatlap</small>';
    m.classList.toggle('hide', !kosar.length || sajatLatszik);
  }
  if ($('mbar')) {
    $('mbB').onclick = function () { $('sajat').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { sajatLatszik = e[0].isIntersecting; mbar(); }, { threshold: 0.15 }).observe($('sajat'));
  }
  function kosarRajz() {
    mbar();
    $('db').textContent = kosar.length ? '(' + kosar.length + ' feladat)' : '';
    if (!kosar.length) { $('kosar').innerHTML = '<li class="empty">Még nincs kiválasztott feladat. Bal oldalt a + gombbal adhatsz hozzá.</li>'; return; }
    $('kosar').innerHTML = kosar.map(function (it, i) {
      return '<li><span class="n">' + (i + 1) + '.</span><span class="tx"><span class="kj">' + jelOf(it) + esc(rovid(it)) + '</span><small>' + esc(cimke(it)) + '</small></span>' +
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
    return felv(it) ? '/feladatadatbazis/pdf/' + f : '/erettsegi/' + f;
  }
  function forrasPdf(url) {
    if (!forrasCache[url]) forrasCache[url] = buf(url).then(function (b) { return PDFLib.PDFDocument.load(b, { ignoreEncryption: true }); }).catch(function (e) { delete forrasCache[url]; throw e; });
    return forrasCache[url];
  }
  function slug(s) { return (s || 'feladatlap').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'feladatlap'; }
  function regiok(it, mit) { var x = feladat(it); if (!x) return []; return felv(it) ? (mit === 'f' ? x.t[2] : x.t[3]) : (mit === 'f' ? x.t[5] : x.t[6]); }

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
      var cim = $('cim').value.trim() || 'Feladatlap';
      var fej = mit === 'f' ? cim : cim + ' – javítókulcs';
      var kulon = mit === 'f' && $('oOldal').checked, forras = $('oForras').checked;
      var ink = P.rgb(0.114, 0.153, 0.2), muted = P.rgb(0.36, 0.4, 0.45), patina = P.rgb(0.122, 0.435, 0.392);
      var page = null, y = 0, hiany = [];
      function ujLap() {
        page = doc.addPage([W, H]);
        page.drawText(fej, { x: 40, y: H - 30, size: 11, font: fB, color: ink, maxWidth: W - 160 });
        var br = 'PápaiMatek', bw = fB.widthOfTextAtSize(br, 11);
        page.drawText(br, { x: W - 40 - bw, y: H - 30, size: 11, font: fB, color: patina });
        page.drawLine({ start: { x: 40, y: H - 38 }, end: { x: W - 40, y: H - 38 }, thickness: 0.6, color: P.rgb(0.86, 0.88, 0.85) });
        y = H - TOP;
      }
      for (var i = 0; i < kosar.length; i++) {
        var it = kosar[i];
        st('Készül… ' + (i + 1) + '/' + kosar.length + '. feladat');
        var regs = regiok(it, mit);
        if (!regs || !regs.length) { hiany.push(i + 1); continue; }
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
          page.drawText(t2, { x: 40 + fB.widthOfTextAtSize(t1, 11.5), y: y - 12, size: 10, font: fR, color: muted, maxWidth: W - 100 - fB.widthOfTextAtSize(t1, 11.5) });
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
      if (!page) { st('A kiválasztott feladatokhoz nincs ' + (mit === 'f' ? 'feladatlap' : 'javítókulcs') + '.', true); return; }
      var lapok = doc.getPages();
      lapok.forEach(function (pg, j) {
        var s = 'papaimatek.hu  ·  ' + (j + 1) + ' / ' + lapok.length, sw = fR.widthOfTextAtSize(s, 9);
        pg.drawText(s, { x: (W - sw) / 2, y: 18, size: 9, font: fR, color: muted });
      });
      doc.setTitle(fej); doc.setAuthor('PápaiMatek – papaimatek.hu'); doc.setCreator('papaimatek.hu feladatlap-összeállító');
      var bytes = await doc.save();
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      a.download = slug(cim) + (mit === 'f' ? '-feladatlap' : '-javitokulcs') + '.pdf';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      st('Kész: ' + a.download + ' (' + lapok.length + ' oldal)' + (hiany.length ? ' – kimaradt (nincs hozzá rész): ' + hiany.join(', ') + '.' : ''));
      try { if (window.gtag) gtag('event', 'feladatlap_letoltes', { tipus: mit, db: kosar.length }); } catch (e) {}
    } catch (e) {
      console.error(e); st('Hiba történt a PDF készítésekor: ' + (e && e.message || e), true);
    } finally { gombok.forEach(function (b) { b.disabled = false; }); }
  }

  // ---------- indulás ----------
  function tipusGombok() { Array.prototype.forEach.call($('tipus').querySelectorAll('button'), function (x) { x.classList.toggle('on', x.dataset.t === tipus); }); }
  Array.prototype.forEach.call($('tipus').querySelectorAll('button'), function (b) {
    b.onclick = function () { tipus = b.dataset.t; limit = 60; tipusGombok(); ment(); szurok(); };
  });
  $('mind').onclick = function () {
    var mod = valasztas.mod || 'sor', R = mod === 'tema' ? aktSorok.slice(0, limit) : aktSorok;
    R.forEach(function (r) { if ((r.t[tipus === 'F' ? 2 : 5] || []).length && !benne(r.k, r.t[0])) kosar.push({ k: r.k, n: r.t[0] }); });
    ment(); lista(); kosarRajz();
  };
  Array.prototype.forEach.call($('mod').querySelectorAll('button'), function (b) {
    b.onclick = function () { valasztas.mod = b.dataset.m; limit = 60; ment(); szurok(); };
  });
  $('urit').onclick = function () { if (!kosar.length) return; kosar = []; ment(); lista(); kosarRajz(); };
  $('cim').oninput = ment; $('oOldal').onchange = ment; $('oForras').onchange = ment;
  $('dlF').onclick = function () { keszit('f'); };
  $('dlU').onclick = function () { keszit('u'); };
  st('Feladatok betöltése…');
  Promise.all([json('/feladatsor/adat/felveteli.json?v=' + V), json('/feladatsor/adat/targyak.json?v=' + V)]).then(function (r) {
    F = r[0].F; TARGY = r[1];
    var s = mentettOlvas();
    if (s) { kosar = s.kosar || []; $('cim').value = s.cim || ''; valasztas = s.v || {}; tipus = s.t || 'F'; if (s.oo === false) $('oOldal').checked = false; if (s.of === false) $('oForras').checked = false; }
    var kell = {}; kosar.forEach(function (it) { if (!felv(it)) kell[targy(it)] = 1; });
    var u = new URLSearchParams(location.search); if (u.get('targy')) { tipus = 'E'; valasztas.d = u.get('targy'); } else if (u.get('felveteli') != null) tipus = 'F';
    return Promise.all(Object.keys(kell).map(function (d) { return targyTolt(d).catch(function () {}); }));
  }).then(function () {
    kosar = kosar.filter(function (it) { return feladat(it); });
    tipusGombok(); szurok(); kosarRajz(); st('');
  }).catch(function (e) { console.error(e); st('Nem sikerült betölteni a feladatlistát. Frissítsd az oldalt.', true); });
})();
