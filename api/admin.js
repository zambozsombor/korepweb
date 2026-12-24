/* PápaiMatek admin API – csak az ADMIN_EMAILS-ben megadott, bejelentkezett fiók érheti el.
   Minden kérés: POST /api/admin  { muvelet: '...', ...adatok }  + Authorization: Bearer <a bejelentkezett felhasználó tokenje> */
const K = require('./_8het-kozos.js');
const T = require('./_tanitvany-kozos.js');
const G = require('./_gcal.js');
const F = require('./_foglalas-kozos.js');
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://duiskdduecldmkuylckb.supabase.co';
const ALAP_URL = 'https://www.papaimatek.hu';

const kulcsFejlec = () => {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Object.assign({ apikey: key }, key && key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {});
};

async function adminFelhasznalo(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!m) return null;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${m[1]}` },
  });
  if (!r.ok) return null;
  const u = await r.json();
  const engedett = String(process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  if (!u || !u.email || !engedett.includes(String(u.email).toLowerCase())) return null;
  return u;
}

/* ---------- segédek ---------- */
const sb = (ut, o) => K.supabase(ut, o || { method: 'GET' });
let HIBAK = [];
const puha = (ut) => sb(ut).catch((e) => { HIBAK.push(ut.split('?')[0] + ': ' + e.message.slice(0, 200)); return []; });
const enc = encodeURIComponent;
const uuid = (s) => (/^[0-9a-f-]{36}$/i.test(String(s || '')) ? String(s) : null);
const szoveg = (v, max) => { if (v == null) return null; const s = String(v).trim().slice(0, max || 500); return s || null; };
const egesz = (v) => { if (v === '' || v == null) return null; const n = Math.round(Number(v)); return Number.isFinite(n) ? n : null; };

function szur(b, mezok) {
  const o = {};
  for (const [k, t] of Object.entries(mezok)) {
    if (!(k in b)) continue;
    const v = b[k];
    if (t === 'int') o[k] = egesz(v);
    else if (t === 'bool') o[k] = !!v;
    else if (t === 'ts' || t === 'date') o[k] = v ? String(v) : null;
    else if (t === 'json') o[k] = v == null ? [] : v;
    else if (Array.isArray(t)) { if (t.includes(v)) o[k] = v; }
    else o[k] = szoveg(v, t);
  }
  if (o.meet_link && !/^https:\/\/\S+$/i.test(o.meet_link)) throw hiba('Az óralink https://-sel kezdődjön (pl. https://meet.google.com/...).');
  return o;
}

const TANITVANY = {
  nev: 120, evfolyam: 40, iskola: 160, cel_iskola: 200, diak_email: 160, diak_telefon: 40,
  szulo_nev: 120, szulo_email: 160, szulo_telefon: 40, szamla_nev: 160, szamla_irsz: 10, szamla_varos: 80, szamla_cim: 200,
  szolgaltatas_id: 'int', egyedi_ar: 'int', helyszin: ['papa', 'ugod', 'online', null], statusz: ['aktiv', 'szunetel', 'befejezett'],
  csoport_jelentkezes_id: 'int', megjegyzes: 4000, meet_link: 300,
};
const ORA = { tanitvany_id: 40, kezdes: 'ts', perc: 'int', statusz: ['tervezett', 'megtartott', 'lemondott', 'elmaradt'], fizetos: 'bool', ar: 'int', tema: 300, jegyzet: 4000, meet_link: 300, diak_megjegyzes: 2000 };
const BEFIZETES = { tanitvany_id: 40, datum: 'date', osszeg: 'int', mod: ['keszpenz', 'atutalas', 'kartya', 'egyeb'], szamlazva: 'bool', szamlaszam: 60, megjegyzes: 1000 };
const SZOLGALTATAS = { nev: 120, perc: 'int', ar: 'int', aktiv: 'bool', sorrend: 'int' };
const KIADAS = { tanitvany_id: 40, cim: 200, leiras: 4000, feladatok: 'json', hatarido: 'ts', statusz: ['kiadva', 'beadva', 'javitando', 'kesz'], visszajelzes: 4000 };

// egy óra díja: ha lemondott/elmaradt és nem fizetős → 0
const oraDij = (o) => (o.statusz === 'megtartott' || ((o.statusz === 'lemondott' || o.statusz === 'elmaradt') && o.fizetos) ? (o.ar || 0) : 0);

function egyenlegek(orak, befizetesek) {
  const e = {};
  const t = (id) => (e[id] = e[id] || { dij: 0, fizetve: 0, orak_szama: 0, megtartott: 0, kovetkezo: null, utolso: null });
  const most = Date.now();
  for (const o of orak) {
    if (!o.tanitvany_id) continue;
    const x = t(o.tanitvany_id);
    x.dij += oraDij(o);
    if (o.statusz === 'megtartott') { x.megtartott++; x.orak_szama++; if (!x.utolso || o.kezdes > x.utolso) x.utolso = o.kezdes; }
    if (o.statusz === 'tervezett' && Date.parse(o.kezdes) >= most - 3600e3 && (!x.kovetkezo || o.kezdes < x.kovetkezo)) x.kovetkezo = o.kezdes;
  }
  for (const b of befizetesek) t(b.tanitvany_id).fizetve += b.osszeg || 0;
  for (const id in e) e[id].egyenleg = e[id].fizetve - e[id].dij; // negatív = tartozás
  return e;
}

async function oraAr(tanitvanyId) {
  const t = (await sb(`tanitvanyok?id=eq.${tanitvanyId}&select=egyedi_ar,szolgaltatas_id`))[0];
  if (!t) return { ar: null, perc: null };
  if (t.egyedi_ar != null) {
    let perc = null;
    if (t.szolgaltatas_id) { const s = (await sb(`szolgaltatasok?id=eq.${t.szolgaltatas_id}&select=perc`))[0]; perc = s && s.perc; }
    return { ar: t.egyedi_ar, perc };
  }
  if (!t.szolgaltatas_id) return { ar: null, perc: null };
  const s = (await sb(`szolgaltatasok?id=eq.${t.szolgaltatas_id}&select=ar,perc`))[0];
  return s ? { ar: s.ar, perc: s.perc } : { ar: null, perc: null };
}

// a nem foglalható sávok közül az, amelyikbe az óra beleér (heti sávnál a napi feloldást is figyelembe veszi)
function savban(o, tiltasok) {
  const s0 = Date.parse(o.kezdes), e0 = s0 + (o.perc || 60) * 60e3, nap = F.bpDatum(s0);
  return tiltasok.find((x) => {
    if (x.tipus === 'egyszeri') return s0 < Date.parse(x.vege) && e0 > Date.parse(x.kezdes);
    if (x.tipus !== 'heti' || x.nap !== F.bpNap(nap)) return false;
    const a = F.bpIdo(nap, x.tol), z = F.bpIdo(nap, x.ig);
    return s0 < z && e0 > a && !tiltasok.some((n) => n.tipus === 'nyitas' && Date.parse(n.kezdes) <= a && Date.parse(n.vege) >= z);
  });
}
const fizetettOra = (o) => !!(o.stripe_payment_intent && !o.visszaterites_at);
const savOra = (o) => ({ id: o.id, kezdes: o.kezdes, nev: (o.tanitvanyok && o.tanitvanyok.nev) || o.gcal_cim || 'óra', fizetett: fizetettOra(o) });

/* ---------- műveletek ---------- */
const M = {
  async attekintes() {
    const [szolg, tan, orak, bef, cs, egy] = await Promise.all([
      sb('szolgaltatasok?select=*&order=sorrend,id'),
      sb('tanitvanyok?select=*&order=nev'),
      sb('orak?select=id,tanitvany_id,kezdes,perc,statusz,fizetos,ar,tema,gcal_cim,meet_link&order=kezdes'),
      sb('befizetesek?select=tanitvany_id,osszeg'),
      puha('csoport_jelentkezesek?select=id,statusz,teszt&teszt=is.false'),
      puha('jelentkezesek?select=id'),
    ]);
    const [beadott, lejart, latott, csMax, egyMax, kerelmek] = await Promise.all([
      sb('kiadasok?statusz=eq.beadva&select=id,cim,beadva_at,hatarido,tanitvany_id,tanitvanyok(nev)&order=beadva_at'),
      sb(`kiadasok?statusz=in.(kiadva,javitando)&hatarido=lt.${new Date().toISOString()}&select=id,cim,hatarido,tanitvany_id,tanitvanyok(nev)&order=hatarido`),
      sb('admin_beallitasok?kulcs=eq.latott_jelentkezes&select=ertek'),
      puha('csoport_jelentkezesek?select=id,diak_nev,teszt,statusz&order=id.desc&limit=200'),
      puha('jelentkezesek?select=id,nev&order=id.desc&limit=200'),
      puha('ora_kerelmek?statusz=eq.uj&select=*,orak(*),tanitvanyok(nev)&order=created_at'),
    ]);
    // első órák, amelyek már elmúltak, de a foglalót még nem zártad le
    const foglaloLezarando = await puha(`jelentkezesek?foglalo_statusz=eq.fizetve&elso_ora_kezdes=lt.${enc(new Date(Date.now() - 1800e3).toISOString())}&select=id,nev,diak_nev,elso_ora_kezdes&order=elso_ora_kezdes`);
    const lat = (latott[0] && latott[0].ertek) || { cs: 0, egy: 0 };
    const ujCs = csMax.filter((x) => x.teszt !== true && x.id > (lat.cs || 0));
    const ujEgy = egyMax.filter((x) => x.id > (lat.egy || 0));
    const e = egyenlegek(orak, bef);
    const most = Date.now();
    const het = most + 7 * 864e5;
    return {
      szolgaltatasok: szolg,
      tanitvanyok: tan.map((t) => Object.assign({}, t, { _e: e[t.id] || { dij: 0, fizetve: 0, egyenleg: 0, orak_szama: 0, megtartott: 0 } })),
      kovetkezo_orak: orak.filter((o) => o.statusz === 'tervezett' && Date.parse(o.kezdes) >= most - 3600e3 && Date.parse(o.kezdes) <= het),
      hozzarendelendo: orak.filter((o) => !o.tanitvany_id),
      beadott, lejart, uj_jelentkezok: { csoport: ujCs, egyeni: ujEgy }, kerelmek, foglalo_lezarando: foglaloLezarando,
      // online óra a következő 3 napban, amihez még nincs link
      link_nelkul: orak.filter((o) => o.statusz === 'tervezett' && !o.meet_link && o.tanitvany_id && Date.parse(o.kezdes) > most && Date.parse(o.kezdes) < most + 3 * 864e5
        && (tan.find((t) => t.id === o.tanitvany_id) || {}).helyszin === 'online'),
      lezaratlan: orak.filter((o) => o.tanitvany_id && o.statusz === 'tervezett' && Date.parse(o.kezdes) < most - 3600e3).length,
      jelentkezok: { csoport: cs.length, csoport_fizetve: cs.filter((x) => x.statusz === 'fizetve').length, egyeni: egy.length },
    };
  },

  async tanitvany(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const [t, orak, bef, kiad] = await Promise.all([
      sb(`tanitvanyok?id=eq.${id}&select=*`),
      sb(`orak?tanitvany_id=eq.${id}&select=*&order=kezdes.desc`),
      sb(`befizetesek?tanitvany_id=eq.${id}&select=*&order=datum.desc,created_at.desc`),
      sb(`kiadasok?tanitvany_id=eq.${id}&select=*,beadas_fajlok(id,nev,meret,tipus,created_at)&order=created_at.desc`),
    ]);
    if (!t[0]) throw hiba('Nincs ilyen tanítvány.');
    let fiok = null;
    if (t[0].user_id) {
      const p = await puha(`profiles?id=eq.${t[0].user_id}&select=*`);
      fiok = p[0] || { id: t[0].user_id };
    }
    return { tanitvany: t[0], orak, befizetesek: bef, kiadasok: kiad, fiok, egyenleg: egyenlegek(orak, bef)[id] || { dij: 0, fizetve: 0, egyenleg: 0 } };
  },

  async tanitvany_mentes(b) {
    const d = szur(b, TANITVANY);
    if ('nev' in d && !d.nev) throw hiba('A név kötelező.');
    d.updated_at = new Date().toISOString();
    const id = uuid(b.id);
    if (id) {
      const elotte = ('meet_link' in d || 'helyszin' in d || 'nev' in d) ? (await sb(`tanitvanyok?id=eq.${id}&select=meet_link,helyszin,nev`))[0] : null;
      const t = (await sb(`tanitvanyok?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(d) }))[0];
      // ha a naptáreseményben látszó adat változott, a jövőbeli naptárbeli órák frissüljenek
      if (elotte && t && (elotte.meet_link !== t.meet_link || elotte.helyszin !== t.helyszin || elotte.nev !== t.nev) && G.beallitva()) {
        const jovo = await puha(`orak?tanitvany_id=eq.${id}&naptar_id=not.is.null&kezdes=gte.${enc(new Date().toISOString())}&select=id`);
        if (jovo.length) t._naptar = await naptarba(jovo.map((o) => o.id));
      }
      return t;
    }
    if (!d.nev) throw hiba('A név kötelező.');
    return (await sb('tanitvanyok', { method: 'POST', body: JSON.stringify(d) }))[0];
  },

  async tanitvany_torles(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const t = (await sb(`tanitvanyok?id=eq.${id}&select=user_id`))[0];
    const kiad = await sb(`kiadasok?tanitvany_id=eq.${id}&select=beadas_fajlok(utvonal)`);
    await T.fajlTorles(kiad.flatMap((k) => (k.beadas_fajlok || []).map((f) => f.utvonal)));
    if (t && t.user_id) await T.tanitvanyJeloles(t.user_id, false);
    await naptarbolTorol(`orak?tanitvany_id=eq.${id}&naptar_id=not.is.null&kezdes=gte.${enc(new Date().toISOString())}&select=naptar_id`);
    await sb(`tanitvanyok?id=eq.${id}`, { method: 'DELETE' });
    return { ok: true };
  },

  async ora_mentes(b) {
    // ütközésfigyelés: ha az új / áttett óra (vagy sorozat valamelyik alkalma) más órával fedi egymást,
    // a mentés megáll, és a felület megkérdezi, hogy mégis mentse-e (b.utkozes_ok)
    const utkozes = async (sorok, sajatId) => {
      if (b.utkozes_ok || !sorok.length) return;
      const ido = sorok.map((r) => [Date.parse(r.kezdes), Date.parse(r.kezdes) + (r.perc || 60) * 60e3]);
      const tol = Math.min(...ido.map((x) => x[0])) - 4 * 3600e3, ig = Math.max(...ido.map((x) => x[1]));
      const mas = await puha(`orak?statusz=in.(tervezett,megtartott)&kezdes=gte.${enc(new Date(tol).toISOString())}&kezdes=lt.${enc(new Date(ig).toISOString())}&select=id,kezdes,perc,tanitvanyok(nev)`);
      const utk = [];
      mas.filter((o) => o.id !== sajatId).forEach((o) => {
        const s0 = Date.parse(o.kezdes), e0 = s0 + (o.perc || 60) * 60e3;
        if (ido.some(([a, z]) => a < e0 && z > s0)) utk.push(`${(o.tanitvanyok && o.tanitvanyok.nev) || 'óra'} – ${new Date(s0).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' })}`);
      });
      if (utk.length) { const e = hiba(`Ütközik ${utk.length} másik órával: ${utk.slice(0, 5).join('; ')}${utk.length > 5 ? ' …' : ''}`); e.utkozes = true; throw e; }
    };
    // nem foglalható sávba nem kerülhet jövőbeli óra; tiltas_id: az a heti sáv, amelyikből az állandó óra lesz
    const tiltottak = async (sorok) => {
      const jovo = sorok.filter((x) => Date.parse(x.kezdes) >= Date.now() && !['lemondott', 'elmaradt'].includes(x.statusz));
      if (!jovo.length) return [];
      const t = (await puha('foglalasi_tiltasok?select=*')).filter((x) => x.id !== b.tiltas_id);
      return jovo.filter((x) => savban(x, t));
    };
    const TILTOTT = 'Ez az időpont nem foglalható. Válassz másikat, vagy előbb tedd újra foglalhatóvá a sávot az Órarendben.';
    const d = szur(b, ORA);
    if ('tanitvany_id' in d) d.tanitvany_id = uuid(d.tanitvany_id);
    const id = uuid(b.id);
    if (!id) {
      if (!d.kezdes) throw hiba('Az óra időpontja kötelező.');
      if (d.tanitvany_id && (d.ar == null || d.perc == null)) {
        const a = await oraAr(d.tanitvany_id);
        if (d.ar == null) d.ar = a.ar;
        if (d.perc == null && a.perc) d.perc = a.perc;
      }
      if (d.perc == null) d.perc = 60; // a perc kötelező (NOT NULL): ha se megadva, se szolgáltatásból nem jön, 60 perc
      if (d.statusz === 'lemondott' && !('fizetos' in b)) d.fizetos = false;
      const ism = b.ismetles || {};
      const lepes = ism.gyakorisag === 'het' ? 7 : (ism.gyakorisag === '2het' ? 14 : 0);
      if (lepes) {
        const kezd = new Date(d.kezdes);
        const igDatum = ism.ig ? Date.parse(ism.ig + 'T23:59:59') : null;
        const db = Math.min(Number(ism.db) || 0, 60);
        if (!igDatum && !db) throw hiba('Ismétlésnél add meg az utolsó alkalom dátumát vagy az alkalmak számát.');
        const sorozat = require('crypto').randomUUID();
        let sorok = [];
        for (let i = 0; i < 60; i++) {
          // a helyi (budapesti) időpont maradjon, téli/nyári időszámítás-váltáskor is
          const t = new Date(kezd.getTime() + i * lepes * 864e5);
          const eltolas = (budapestOffset(kezd) - budapestOffset(t)) * 60e3;
          const k = new Date(t.getTime() + eltolas);
          if (db && i >= db) break;
          if (igDatum && k.getTime() > igDatum) break;
          sorok.push(Object.assign({}, d, { kezdes: k.toISOString(), sorozat_id: sorozat, updated_at: new Date().toISOString() }));
        }
        if (!sorok.length) throw hiba('Az ismétlési beállítással egy alkalom sem jön ki.');
        // a nem foglalható napokra eső alkalmak (pl. szünet) kimaradnak a sorozatból
        const kimarad = await tiltottak(sorok);
        sorok = sorok.filter((x) => !kimarad.includes(x));
        if (!sorok.length) throw hiba(TILTOTT);
        await utkozes(sorok);
        const ki = await sb('orak', { method: 'POST', body: JSON.stringify(sorok) });
        const nap = await naptarba(ki.map((o) => o.id));
        return Object.assign({}, ki[0], { _db: ki.length, _kimaradt: kimarad.length, _naptar: nap });
      }
    } else if (d.tanitvany_id && b.ar_ujra) {
      const a = await oraAr(d.tanitvany_id); d.ar = a.ar; if (a.perc) d.perc = a.perc;
    }
    if (id && 'perc' in d && d.perc == null) delete d.perc; // üres mező szerkesztéskor: marad a régi időtartam
    if (id && 'ar' in d && d.ar == null) { // üres díjmező: az árlista szerinti ár (a mező címkéje szerint)
      const tid = d.tanitvany_id || ((await sb(`orak?id=eq.${id}&select=tanitvany_id`))[0] || {}).tanitvany_id;
      if (tid) { const a = await oraAr(tid); if (a.ar != null) d.ar = a.ar; else delete d.ar; } else delete d.ar;
    }
    d.updated_at = new Date().toISOString();
    const elotte = id && d.kezdes ? (await sb(`orak?id=eq.${id}&select=kezdes,perc`))[0] : null;
    const mozog = !id || (elotte && (Date.parse(elotte.kezdes) !== Date.parse(d.kezdes) || (d.perc && d.perc !== elotte.perc)));
    if (mozog && (await tiltottak([{ kezdes: d.kezdes, perc: d.perc || (elotte && elotte.perc), statusz: d.statusz }])).length) throw hiba(TILTOTT);
    if (!id) await utkozes([d]);
    else if (elotte && (Date.parse(elotte.kezdes) !== Date.parse(d.kezdes) || (d.perc && d.perc !== elotte.perc))) await utkozes([{ kezdes: d.kezdes, perc: d.perc || elotte.perc }], id);
    const ora = id
      ? (await sb(`orak?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(d) }))[0]
      : (await sb('orak', { method: 'POST', body: JSON.stringify(d) }))[0];
    const nap = ora ? await naptarba([ora.id]) : null;
    // előre (online) kifizetett óra, amelyet lemondottnak / elmaradtnak jelöltél díj nélkül: a díj automatikusan visszajár
    let visszaterites = null;
    if (ora && ora.stripe_payment_intent && !ora.visszaterites_at && (ora.statusz === 'lemondott' || ora.statusz === 'elmaradt') && !ora.fizetos) {
      try {
        const v = await F.oraVisszaterites(ora, ora.statusz === 'lemondott' ? 'a tanár / díjmentes lemondás' : 'díjmentesen elmaradt óra');
        visszaterites = v ? { ok: true, osszeg: v.osszeg } : null;
        if (v && b.ertesit !== false) {
          const t = (await sb(`tanitvanyok?id=eq.${ora.tanitvany_id}&select=*`))[0];
          if (t) await F.visszateritesLevel(t, ora, v).catch((e) => console.error('[admin] visszautalás-értesítő', e.message));
        }
      } catch (e) {
        visszaterites = { ok: false, hiba: `A Stripe nem fogadta el a visszautalást: ${e.message}. Indítsd kézzel a Stripe felületén.` };
      }
    }
    // ha áttetted az órát, és a diák kért módosítást, a kérés lezárul, a diák e-mailt kap az új időpontról
    let kerelem = null;
    if (ora && elotte && Date.parse(elotte.kezdes) !== Date.parse(ora.kezdes)) {
      const nyitott = await puha(`ora_kerelmek?ora_id=eq.${ora.id}&statusz=eq.uj&tipus=eq.modositas&select=id`);
      if (nyitott.length) {
        kerelem = await M.kerelem_lezaras({ id: nyitott[0].id, statusz: 'kesz', valasz: szoveg(b.kerelem_valasz, 1000) || 'Áttettem az órát az új időpontra.' }).catch((e) => ({ hiba: e.message }));
      }
    }
    return Object.assign({}, ora, { _naptar: nap, _kerelem: kerelem, _visszaterites: visszaterites });
  },

  async kerelem_lezaras(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const st = b.statusz === 'elutasitva' ? 'elutasitva' : 'kesz';
    const k = (await sb(`ora_kerelmek?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ statusz: st, valasz: szoveg(b.valasz, 1000), lezarva_at: new Date().toISOString() }) }))[0];
    if (!k) throw hiba('Nincs ilyen kérés.');
    let ertesites = null;
    if (k.tipus === 'modositas' && b.ertesit !== false) {
      const [t, o] = await Promise.all([sb(`tanitvanyok?id=eq.${k.tanitvany_id}&select=*`), k.ora_id ? sb(`orak?id=eq.${k.ora_id}&select=kezdes`) : []]);
      try { ertesites = await T.ertesitDiakKerelem(t[0], k, o[0]); } catch (e) { ertesites = { kuldve: false, ok: e.message.slice(0, 120) }; }
    }
    return Object.assign({}, k, { _ertesites: ertesites });
  },

  // előre (online) kifizetett, vissza nem utalt óra nem törölhető (a pénz nyoma nem veszhet el): előbb le kell mondani
  // → a díj automatikusan visszajár, vagy „lemondott, fizetős”-ként megmarad
  async _fizetettVedelem(felt) {
    const l = await sb(`${felt}&stripe_payment_intent=not.is.null&visszaterites_at=is.null&select=id,kezdes`).catch(() => []);
    if (l.length) throw hiba(`${l.length === 1 ? 'Ez az óra' : `${l.length} óra`} online ki van fizetve (${l.map((o) => new Date(o.kezdes).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })).join(', ')}), ezért nem törölhető. Állítsd „lemondott” állapotúra: díj nélkül a díj automatikusan visszamegy a kártyára, „fizetős” jelöléssel megmarad.`);
  },

  // egy tanítvány összes jövőbeli, még tervezett órájának törlése (a megtartott / múltbeli órák a számlázás miatt maradnak)
  async ora_torles_tanitvany(b) {
    const id = uuid(b.tanitvany_id); if (!id) throw hiba('Hiányzó azonosító.');
    const felt = `orak?tanitvany_id=eq.${id}&statusz=eq.tervezett&kezdes=gte.${enc(new Date().toISOString())}`;
    await M._fizetettVedelem(felt);
    await naptarbolTorol(`${felt}&naptar_id=not.is.null&select=naptar_id`);
    const torolt = await sb(felt, { method: 'DELETE' });
    return { ok: true, db: (torolt || []).length };
  },

  // több óra törlése egyszerre (pl. egy állandó óra hátralévő alkalmai); csak tervezett órát töröl
  async ora_torles_tobb(b) {
    const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(uuid).filter(Boolean))].slice(0, 200);
    if (!ids.length) throw hiba('Nincs kijelölt óra.');
    const felt = `orak?id=in.(${ids.join(',')})&statusz=eq.tervezett`;
    await M._fizetettVedelem(felt);
    await naptarbolTorol(`${felt}&naptar_id=not.is.null&select=naptar_id`);
    const torolt = await sb(felt, { method: 'DELETE' });
    return { ok: true, db: (torolt || []).length };
  },

  async ora_egy(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const o = (await sb(`orak?id=eq.${id}&select=*,tanitvanyok(nev)`))[0];
    if (!o) throw hiba('Nincs ilyen óra.');
    return o;
  },

  async ora_torles(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    if (b.kovetkezok) {
      const o = (await sb(`orak?id=eq.${id}&select=sorozat_id,kezdes`))[0];
      if (o && o.sorozat_id) {
        await M._fizetettVedelem(`orak?or=(id.eq.${id},and(sorozat_id.eq.${o.sorozat_id},kezdes.gte.${enc(o.kezdes)},statusz.eq.tervezett))`);
        await naptarbolTorol(`orak?or=(id.eq.${id},and(sorozat_id.eq.${o.sorozat_id},kezdes.gte.${enc(o.kezdes)},statusz.eq.tervezett))&naptar_id=not.is.null&select=naptar_id`);
        const torolt = await sb(`orak?sorozat_id=eq.${o.sorozat_id}&kezdes=gte.${enc(o.kezdes)}&statusz=eq.tervezett`, { method: 'DELETE' });
        await sb(`orak?id=eq.${id}`, { method: 'DELETE' });
        return { ok: true, db: (torolt || []).length };
      }
    }
    await M._fizetettVedelem(`orak?id=eq.${id}`);
    await naptarbolTorol(`orak?id=eq.${id}&naptar_id=not.is.null&select=naptar_id`);
    await sb(`orak?id=eq.${id}`, { method: 'DELETE' });
    return { ok: true };
  },

  async naptar_proba() {
    return G.proba();
  },

  // a mai naptól (vagy megadott dátumtól) minden tervezett óra feltöltése a „PápaiMatek órák” naptárba (az importáltak is)
  async naptar_feltoltes(b) {
    const tol = b.tol ? new Date(b.tol).toISOString() : new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
    const szuro = `orak?kezdes=gte.${enc(tol)}&statusz=eq.tervezett&tanitvany_id=not.is.null`;
    const kezd = Math.max(0, egesz(b.offset) || 0);
    const l = await sb(`${szuro}&select=id&order=kezdes,id&limit=1000&offset=${kezd}`);
    const hatar = Date.now() + 45e3; let ok = 0, kesz = 0; const hibak = [];
    for (let i = 0; i < l.length && Date.now() < hatar; i += 10) {
      const r = await naptarba(l.slice(i, i + 10).map((x) => x.id), true);
      ok += r.ok || 0; kesz = i + 10; (r.hibak || []).forEach((h) => hibak.push(h));
      if (hibak.length > 5) break;
    }
    kesz = Math.min(kesz, l.length);
    // a hátralévők száma (a következő hívás innen folytatja)
    const maradt = Math.max(0, l.length - kesz);
    return { ok, maradt, offset: kezd + kesz, hibak: hibak.length ? [...new Set(hibak)] : undefined };
  },

  async orak(b) {
    const tol = b.tol ? `&kezdes=gte.${enc(b.tol)}` : '';
    const ig = b.ig ? `&kezdes=lt.${enc(b.ig)}` : '';
    return sb(`orak?select=*,tanitvanyok(nev)${tol}${ig}&order=kezdes`);
  },

  async befizetes_mentes(b) {
    const d = szur(b, BEFIZETES);
    if ('tanitvany_id' in d) d.tanitvany_id = uuid(d.tanitvany_id);
    const id = uuid(b.id);
    if (!id && (!d.tanitvany_id || !d.osszeg)) throw hiba('Tanítvány és összeg kötelező.');
    return id
      ? (await sb(`befizetesek?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(d) }))[0]
      : (await sb('befizetesek', { method: 'POST', body: JSON.stringify(d) }))[0];
  },

  async befizetes_torles(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    await sb(`befizetesek?id=eq.${id}`, { method: 'DELETE' });
    return { ok: true };
  },

  async szolgaltatas_mentes(b) {
    const d = szur(b, SZOLGALTATAS);
    const id = egesz(b.id);
    if (!id && (!d.nev || d.ar == null)) throw hiba('Név és ár kötelező.');
    return id
      ? (await sb(`szolgaltatasok?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(d) }))[0]
      : (await sb('szolgaltatasok', { method: 'POST', body: JSON.stringify(d) }))[0];
  },

  async jelentkezok() {
    const [cs, egy, tan] = await Promise.all([
      puha('csoport_jelentkezesek?select=*&order=id.desc'),
      puha('jelentkezesek?select=*&order=id.desc'),
      sb('tanitvanyok?select=id,nev,csoport_jelentkezes_id,diak_email,szulo_email'),
    ]);
    egy.forEach((x) => { delete x.token_hash; });
    return { csoport: cs, egyeni: egy, tanitvanyok: tan, foglalo_ft: F.FOGLALO_FT };
  },

  // minden eddigi weboldali jelentkezőt felvesz tanítványnak (a teszt-jelentkezéseket és a már felvetteket kihagyja)
  async jelentkezok_import() {
    const [cs, egy, tan, szolg] = await Promise.all([
      puha('csoport_jelentkezesek?select=*&order=id'),
      puha('jelentkezesek?select=*&order=id'),
      sb('tanitvanyok?select=id,nev,csoport_jelentkezes_id,diak_email,szulo_email,megjegyzes'),
      sb('szolgaltatasok?select=id,nev'),
    ]);
    const kisb = (x) => String(x || '').trim().toLowerCase();
    const emailek = new Set(); const csIdk = new Set();
    tan.forEach((t) => { [t.diak_email, t.szulo_email].forEach((e) => e && emailek.add(kisb(e))); if (t.csoport_jelentkezes_id) csIdk.add(t.csoport_jelentkezes_id); });
    const szid = (re) => { const x = szolg.find((s) => re.test(s.nev)); return x ? x.id : null; };
    const SZ8 = szid(/^8\. osztályos/), SZ57 = szid(/^5–7/), SZKOZ = szid(/^Középiskolás/), SZ46 = szid(/^4\. \/ 6\./);
    const HELY = { papa: 'papa', ugod: 'ugod', online: 'online' };
    const uj = [];
    const mikor = (r) => { for (const k of ['created_at', 'letrehozva', 'inserted_at', 'datum', 'idopont', 'fizetve_at', 'elallas_beleegyezes_at']) if (r[k]) return r[k]; return null; };
    const datumHu = (r) => { const x = mikor(r); return x ? new Date(x).toLocaleDateString('hu-HU', { timeZone: 'Europe/Budapest' }) : 'ismeretlen dátum'; };
    let tesztDb = 0, marVolt = 0;
    for (const x of cs) {
      if (x.teszt === true) { tesztDb++; continue; }
      if (csIdk.has(x.id)) { marVolt++; continue; }
      const em = [kisb(x.diak_email), kisb(x.email)].filter(Boolean);
      if (em.some((e) => emailek.has(e))) { marVolt++; continue; }
      em.forEach((e) => emailek.add(e));
      uj.push({
        nev: szoveg(x.diak_nev, 120) || '(név nélkül)', evfolyam: '8.', diak_email: szoveg(x.diak_email, 160),
        szulo_nev: szoveg(x.szulo_nev, 120), szulo_email: szoveg(x.email, 160), szulo_telefon: szoveg(x.telefon, 40),
        szamla_nev: szoveg(x.szamla_nev, 160), szamla_irsz: szoveg(x.szamla_irsz, 10), szamla_varos: szoveg(x.szamla_varos, 80), szamla_cim: szoveg(x.szamla_cim, 200),
        helyszin: 'online', statusz: 'aktiv', csoport_jelentkezes_id: x.id,
        megjegyzes: `Weboldali jelentkezés: 8 hét – 8 felvételi feladatsor (${datumHu(x)}, ${x.statusz === 'fizetve' ? 'fizetve' : 'nem fizetett: ' + (x.statusz || '?')})${x.megjegyzes ? '\n' + x.megjegyzes : ''}`,
      });
    }
    for (const x of egy) {
      const e = kisb(x.email);
      if (e && emailek.has(e)) { marVolt++; continue; }
      if (e) emailek.add(e);
      const o = Number(x.osztaly);
      const sz = o === 8 ? SZ8 : (o >= 5 && o <= 7 ? SZ57 : (o >= 9 ? SZKOZ : (o === 4 || o === 3 ? SZ46 : null)));
      const szulo = x.ki === 'szulo';
      uj.push(Object.assign({
        nev: szulo ? `${szoveg(x.nev, 100) || 'Szülő'} gyermeke` : (szoveg(x.nev, 120) || '(név nélkül)'),
        evfolyam: x.osztaly ? `${x.osztaly}.` : null, szolgaltatas_id: sz, helyszin: HELY[x.helyszin] || null, statusz: 'aktiv',
        megjegyzes: `Weboldali jelentkezés egyéni órára (${datumHu(x)})${x.idopontok ? '\nAlkalmas időpontok: ' + (typeof x.idopontok === 'string' ? x.idopontok : JSON.stringify(x.idopontok)) : ''}${szulo ? '\nA gyermek nevét még ki kell tölteni.' : ''}`,
      }, szulo
        ? { szulo_nev: szoveg(x.nev, 120), szulo_email: szoveg(x.email, 160), szulo_telefon: szoveg(x.telefon, 40) }
        : { diak_email: szoveg(x.email, 160), diak_telefon: szoveg(x.telefon, 40) }));
    }
    // tömeges beszúrásnál minden sornak ugyanazok a mezői kellenek
    const mezok = [...new Set(uj.flatMap((r) => Object.keys(r)))];
    const sorok = uj.map((r) => Object.fromEntries(mezok.map((k) => [k, r[k] === undefined ? null : r[k]])));
    sorok.forEach((r) => { if (!r.statusz) r.statusz = 'aktiv'; });
    if (sorok.length) await sb('tanitvanyok', { method: 'POST', body: JSON.stringify(sorok) });
    return { felveve: uj.length, osszes_8het: cs.length, osszes_egyeni: egy.length, teszt: tesztDb, mar_felvett: marVolt };
  },

  // egyéni jelentkezés: az első óra időpontjának kiküldése megerősítésre (szülőnek / nagykorú diáknak), 24 órás linkkel
  async jelentkezes_idopont(b) {
    const id = egesz(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const j = (await sb(`jelentkezesek?id=eq.${id}&select=*`))[0];
    if (!j) throw hiba('Nincs ilyen jelentkezés.');
    if (j.foglalo_statusz || j.statusz === 'vegleges') throw hiba('Ez a foglalás már végleges. Az időpontot az Órák között módosíthatod.');
    const kezdes = b.kezdes ? new Date(b.kezdes) : null;
    if (!kezdes || isNaN(kezdes)) throw hiba('Add meg az időpontot.');
    if (kezdes.getTime() < Date.now() + 2 * 3600e3) throw hiba('Az első óra legalább 2 órával későbbi legyen.');
    const perc = egesz(b.perc) || 60;
    const meet = szoveg(b.meet_link, 300);
    if (meet && !/^https:\/\/\S+$/i.test(meet)) throw hiba('Az óralink https://-sel kezdődjön.');
    const c = F.cimzett(j);
    if (!c.email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email)) throw hiba('Ennél a jelentkezésnél nincs érvényes (szülői) e-mail-cím.');
    const token = F.ujToken();
    // a link 24 óráig él, de legkésőbb 1 órával az óra előtt lejár
    const lejar = new Date(Math.min(Date.now() + F.MEGEROSITES_ORA * 3600e3, kezdes.getTime() - 3600e3)).toISOString();
    const u = (await sb(`jelentkezesek?id=eq.${id}&foglalo_statusz=is.null&statusz=neq.vegleges`, { method: 'PATCH', body: JSON.stringify({
      statusz: 'megerositesre_var', elso_ora_kezdes: kezdes.toISOString(), elso_ora_perc: perc, meet_link: meet,
      token_hash: F.tokenHash(token), token_lejar: lejar,
    }) }))[0];
    if (!u) throw hiba('Ez a foglalás közben véglegessé vált.');
    const cim = await F.megerositoLevel(u, token);
    return { kuldve: cim, lejar };
  },

  // az első óra után: a foglaló visszautalása vagy megtartása + az óra státusza
  async foglalo_lezaras(b) {
    const id = egesz(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const EREDMENY = {
      megjelent: { vissza: true, ora: 'megtartott' },
      lemondta_idoben: { vissza: true, ora: 'lemondott', kesoi: false },
      nem_jelent_meg: { vissza: false, ora: 'elmaradt' },
      lemondta_keson: { vissza: false, ora: 'lemondott', kesoi: true },
    };
    const e = EREDMENY[b.eredmeny]; if (!e) throw hiba('Ismeretlen eredmény.');
    const j = (await sb(`jelentkezesek?id=eq.${id}&select=*`))[0];
    if (!j) throw hiba('Nincs ilyen jelentkezés.');
    if (j.foglalo_statusz !== 'fizetve') throw hiba('Ennél a jelentkezésnél nincs lezáratlan foglaló.');
    let visszautalas = null;
    if (e.vissza) {
      if (!j.stripe_payment_intent) throw hiba('Hiányzik a Stripe-fizetés azonosítója – a visszautalást a Stripe felületén indítsd.');
      try {
        visszautalas = await K.stripe('refunds', { payment_intent: j.stripe_payment_intent, 'metadata[jelentkezes_id]': String(id), 'metadata[ok]': b.eredmeny });
      } catch (x) {
        if (/charge_already_refunded|already been refunded/i.test(x.message)) visszautalas = { id: 'mar_visszautalva' };
        else throw hiba(`A Stripe nem fogadta el a visszautalást: ${x.message}. Ha jogosultsági hiba: a Stripe-kulcsnál (Developers → API keys → Restricted keys) állítsd a „Charges and Refunds” jogot Write-ra.`);
      }
    }
    const most = new Date().toISOString();
    const u = (await sb(`jelentkezesek?id=eq.${id}&foglalo_statusz=eq.fizetve`, { method: 'PATCH', body: JSON.stringify({
      foglalo_statusz: e.vissza ? 'visszautalva' : 'megtartva', foglalo_lezarva_at: most, statusz: 'lezarva',
    }) }))[0];
    if (!u) throw hiba('Ezt a foglalót közben már lezártad.');
    if (j.ora_id) {
      const ora = { statusz: e.ora, fizetos: false, updated_at: most };
      if (e.ora === 'lemondott') Object.assign(ora, { lemondva_at: most, kesoi_lemondas: !!e.kesoi });
      await sb(`orak?id=eq.${j.ora_id}`, { method: 'PATCH', body: JSON.stringify(ora) });
      await F.naptarSzinkron(j.ora_id).catch((x) => console.error('[admin] naptár', x.message));
    }
    let ertesites = null;
    if (b.ertesit !== false) {
      try { await F.foglaloLevel(u, e.vissza, b.eredmeny); ertesites = { kuldve: true }; } catch (x) { ertesites = { kuldve: false, ok: x.message.slice(0, 120) }; }
    }
    return { ok: true, visszautalva: !!visszautalas, ertesites };
  },

  /* --- szabad idő: heti rend + letiltott sávok --- */
  async szabad_ido_het(b) {
    const tol = Date.parse(b.tol) || Date.now();
    const ig = tol + 7 * 864e5;
    const [savok, tiltasok, orak, tart, sorOrak] = await Promise.all([
      F.foglaltSavok(tol, ig),
      puha('foglalasi_tiltasok?select=*&order=nap,tol,kezdes'),
      sb(`orak?statusz=in.(tervezett,megtartott)&kezdes=gte.${enc(new Date(tol - 864e5).toISOString())}&kezdes=lt.${enc(new Date(ig + 864e5).toISOString())}&select=*,tanitvanyok(nev)`),
      puha(`jelentkezesek?statusz=eq.megerositesre_var&select=id,nev,diak_nev`),
      // az állandó órák: a még hátralévő tervezett órák (sorozatként vagy egyenként felvéve)
      puha(`orak?statusz=eq.tervezett&tanitvany_id=not.is.null&kezdes=gte.${enc(new Date().toISOString())}&select=id,sorozat_id,kezdes,perc,tanitvany_id,stripe_payment_intent,visszaterites_at,tanitvanyok(nev)&order=kezdes`),
    ]);
    const nevek = {}, oraMap = {};
    orak.forEach((o) => { nevek['ora:' + o.id] = (o.tanitvanyok && o.tanitvanyok.nev) || 'Óra'; oraMap[o.id] = o; });
    // csoportosítás: azonos sorozat, vagy azonos diák + hét napja + kezdési idő (budapesti idő szerint)
    const sor = {};
    sorOrak.forEach((o) => {
      const t = new Date(o.kezdes);
      const minta = `${o.tanitvany_id}|${t.toLocaleDateString('en-GB', { timeZone: 'Europe/Budapest', weekday: 'short' })}|${t.toLocaleTimeString('en-GB', { timeZone: 'Europe/Budapest', hour: '2-digit', minute: '2-digit' })}`;
      const kulcs = o.sorozat_id || minta;
      const x = sor[kulcs] || (sor[kulcs] = { kulcs, nev: (o.tanitvanyok && o.tanitvanyok.nev) || '–', tanitvany_id: o.tanitvany_id, kovetkezo: o, db: 0, utolso: o.kezdes, ids: [] });
      x.db++; x.utolso = o.kezdes; x.ids.push(o.id);
    });
    Object.keys(sor).forEach((k) => { if (sor[k].db < 3) delete sor[k]; }); // 1–2 alkalom nem állandó óra
    tart.forEach((j) => { nevek['tartas:' + j.id] = 'Foglalás folyamatban: ' + (j.diak_nev || j.nev); });
    const tm = {}; tiltasok.forEach((x) => { tm[x.id] = x; });
    return {
      rend: F.HETI_REND, szunet: F.SZUNET_PERC, elore_min_ora: F.ELORE_MIN_ORA, elore_max_nap: F.ELORE_MAX_NAP,
      // az egyszeri tiltást a foglaltSavok 'tiltas'-ként adja; az admin felület 'egyszeri'-ként rajzolja
      savok: savok.filter((x) => x.e > tol && x.s < ig).map((x) => ({
        s: new Date(x.s).toISOString(), e: new Date(x.e).toISOString(), ok: x.ok === 'tiltas' ? 'egyszeri' : x.ok, id: x.id,
        nev: x.ok === 'ora' || x.ok === 'tartas' ? nevek[x.ok + ':' + x.id] : ((tm[x.id] && tm[x.id].megjegyzes) || (x.ok === 'heti' ? 'Minden héten' : '')),
      })),
      nyitasok: tiltasok.filter((x) => x.tipus === 'nyitas' && Date.parse(x.vege) > tol && Date.parse(x.kezdes) < ig),
      heti: tiltasok.filter((x) => x.tipus === 'heti'),
      orak: oraMap,
      sorozatok: Object.values(sor),
      // jövőbeli órák, amelyek nem foglalható sávba esnek (a felület felajánlja a törlésüket)
      savban: sorOrak.map((o) => [o, savban(o, tiltasok)]).filter((x) => x[1]).map(([o, x]) => Object.assign(savOra(o), { sav: x.megjegyzes || '' })),
    };
  },

  async tiltas_mentes(b) {
    const HH = /^([01]\d|2[0-3]):[0-5]\d$/;
    const sor = { tipus: b.tipus, megjegyzes: szoveg(b.megjegyzes, 200) };
    if (b.tipus === 'heti') {
      const nap = egesz(b.nap);
      if (!(nap >= 1 && nap <= 7) || !HH.test(b.tol || '') || !HH.test(b.ig || '') || b.ig <= b.tol) throw hiba('Hibás heti idősáv.');
      Object.assign(sor, { nap, tol: b.tol, ig: b.ig });
    } else if (b.tipus === 'egyszeri' || b.tipus === 'nyitas') {
      const k = Date.parse(b.kezdes), v = Date.parse(b.vege);
      if (!k || !v || v <= k) throw hiba('Hibás időszak.');
      if (v - k > 120 * 864e5) throw hiba('Egyszerre legfeljebb 120 napot zárhatsz le.');
      Object.assign(sor, { kezdes: new Date(k).toISOString(), vege: new Date(v).toISOString() });
    } else throw hiba('Ismeretlen típus.');
    // a sávba eső, még el nem kezdődött tervezett órák törlődnek (e-mail nem megy ki; a Google Naptárból is kikerülnek).
    // Az online kifizetett óra itt nem törlődik: azt a felület külön, jóváhagyással mondja le, hogy a díj visszamenjen.
    let erintett = [];
    if (sor.tipus !== 'nyitas') {
      const [orak, nyitasok] = await Promise.all([
        sb(`orak?statusz=eq.tervezett&kezdes=gte.${enc(new Date().toISOString())}${sor.vege ? `&kezdes=lt.${enc(sor.vege)}` : ''}&select=id,kezdes,perc,gcal_cim,stripe_payment_intent,visszaterites_at,tanitvanyok(nev)&order=kezdes`),
        puha('foglalasi_tiltasok?tipus=eq.nyitas&select=*'),
      ]);
      erintett = orak.filter((o) => savban(o, [sor, ...nyitasok]));
      if (b.ellenoriz) return { erintett: erintett.map(savOra) };
      erintett = erintett.filter((o) => !fizetettOra(o));
    }
    const t = (await sb('foglalasi_tiltasok', { method: 'POST', body: JSON.stringify(sor) }))[0];
    let torolt = 0;
    if (erintett.length && b.orak_torlese) {
      const felt = `orak?id=in.(${erintett.map((o) => o.id).join(',')})&statusz=eq.tervezett`;
      await naptarbolTorol(`${felt}&naptar_id=not.is.null&select=naptar_id`);
      torolt = ((await sb(felt, { method: 'DELETE' })) || []).length;
    }
    return Object.assign({}, t, { _torolt_orak: torolt });
  },

  // heti tiltás megjegyzésének (pl. kinek az állandó órája) módosítása
  async tiltas_megjegyzes(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const t = (await sb(`foglalasi_tiltasok?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ megjegyzes: szoveg(b.megjegyzes, 200) }) }))[0];
    if (!t) throw hiba('Nincs ilyen sáv.');
    return t;
  },

  async tiltas_torles(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    await sb(`foglalasi_tiltasok?id=eq.${id}`, { method: 'DELETE' });
    return { ok: true };
  },

  async jelentkezok_latta() {
    const [cs, egy] = await Promise.all([puha('csoport_jelentkezesek?select=id&order=id.desc&limit=1'), puha('jelentkezesek?select=id&order=id.desc&limit=1')]);
    const ertek = { cs: (cs[0] && cs[0].id) || 0, egy: (egy[0] && egy[0].id) || 0 };
    await sb('admin_beallitasok?kulcs=eq.latott_jelentkezes', { method: 'DELETE' });
    await sb('admin_beallitasok', { method: 'POST', body: JSON.stringify({ kulcs: 'latott_jelentkezes', ertek, updated_at: new Date().toISOString() }) });
    return ertek;
  },

  async jelentkezes_torles(b) {
    const id = egesz(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const tabla = b.tabla === 'csoport' ? 'csoport_jelentkezesek' : (b.tabla === 'egyeni' ? 'jelentkezesek' : null);
    if (!tabla) throw hiba('Ismeretlen jelentkezéstípus.');
    await sb(`${tabla}?id=eq.${id}`, { method: 'DELETE' });
    return { ok: true };
  },

  async feladatok() {
    return sb('kiadasok?select=id,cim,statusz,hatarido,beadva_at,created_at,tanitvany_id,tanitvanyok(nev),beadas_fajlok(id,tanartol)&order=created_at.desc&limit=500');
  },

  async fajlok_linkek(b) {
    const id = uuid(b.kiadas_id); if (!id) throw hiba('Hiányzó azonosító.');
    const f = await sb(`beadas_fajlok?kiadas_id=eq.${id}&tanartol=is.false&select=id,nev,utvonal&order=created_at`);
    const out = [];
    for (const x of f) out.push({ nev: x.nev, url: await T.letoltesiLink(x.utvonal, 900) });
    return out;
  },

  async tanar_feltoltes_link(b) {
    const id = uuid(b.kiadas_id); if (!id) throw hiba('Hiányzó azonosító.');
    const k = (await sb(`kiadasok?id=eq.${id}&select=id,tanitvany_id`))[0]; if (!k) throw hiba('Nincs ilyen feladat.');
    const tip = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' }[String(b.tipus || '').toLowerCase()];
    if (!tip) throw hiba('Csak PDF vagy kép tölthető fel.');
    if (!(Number(b.meret) > 0) || Number(b.meret) > 10 * 1024 * 1024) throw hiba('Egy fájl legfeljebb 10 MB lehet.');
    return T.feltoltesiLink(`${k.tanitvany_id}/${k.id}/tanar-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${tip}`);
  },

  async tanar_fajl_mentes(b) {
    const id = uuid(b.kiadas_id); if (!id) throw hiba('Hiányzó azonosító.');
    const k = (await sb(`kiadasok?id=eq.${id}&select=id,tanitvany_id`))[0]; if (!k) throw hiba('Nincs ilyen feladat.');
    const ut = String(b.utvonal || '');
    if (!ut.startsWith(`${k.tanitvany_id}/${k.id}/tanar-`) || ut.includes('..')) throw hiba('Hibás fájl.');
    return (await sb('beadas_fajlok', { method: 'POST', body: JSON.stringify({ kiadas_id: k.id, utvonal: ut, nev: szoveg(b.nev, 160) || 'javítás', meret: egesz(b.meret), tipus: szoveg(b.tipus, 60), tanartol: true }) }))[0];
  },

  async fajl_torles(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const f = (await sb(`beadas_fajlok?id=eq.${id}&select=utvonal`))[0]; if (!f) throw hiba('Nincs ilyen fájl.');
    await sb(`beadas_fajlok?id=eq.${id}`, { method: 'DELETE' });
    await T.fajlTorles([f.utvonal]);
    return { ok: true };
  },

  // Billingo-export (xlsx) sorai → befizetések (csak az újak; sorszám alapján nem duplikál)
  async billingo_import(b) {
    const sorok = Array.isArray(b.sorok) ? b.sorok.slice(0, 2000) : [];
    if (!sorok.length) throw hiba('Üres az export.');
    const norm = (x) => String(x || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const [tan, bef] = await Promise.all([
      sb('tanitvanyok?select=id,nev,szamla_nev&szamla_nev=not.is.null'),
      sb('befizetesek?select=szamlaszam&szamlaszam=not.is.null'),
    ]);
    const megvan = new Set(bef.map((x) => x.szamlaszam));
    const tanNev = {}; tan.forEach((t) => { const k = norm(t.szamla_nev); (tanNev[k] = tanNev[k] || []).push(t); });
    const uj = [], kihagyva = [], marVolt = [];
    for (const r of sorok) {
      const szam = szoveg(r.szamlaszam, 60), vevo = szoveg(r.vevo, 160), osszeg = egesz(r.osszeg), datum = szoveg(r.datum, 10);
      if (!szam || !vevo || !osszeg || !/^\d{4}-\d{2}-\d{2}$/.test(datum || '')) continue;
      if (megvan.has(szam)) { marVolt.push(szam); continue; }
      if (/storn|helyesb/i.test(String(r.tipus || ''))) { kihagyva.push({ szam, vevo, ok: 'sztornó/helyesbítő – kézzel' }); continue; }
      const t = tanNev[norm(vevo)] || [];
      if (t.length !== 1) { kihagyva.push({ szam, vevo, osszeg, ok: t.length ? 'több tanítvány ugyanezzel a számlázási névvel' : 'nincs ilyen számlázási nevű tanítvány' }); continue; }
      const megj = String(r.megj || '').split('\n').filter((x) => !/adómentesség/i.test(x)).join(' ').trim();
      uj.push({ tanitvany_id: t[0].id, datum, osszeg, mod: ({ atutalas: 'atutalas', keszpenz: 'keszpenz', bankkartya: 'kartya', kartya: 'kartya' })[norm(r.mod).replace(/[^a-z]/g, '')] || 'egyeb', szamlazva: true, szamlaszam: szam, megjegyzes: (megj ? megj + ' · ' : '') + 'Billingo-export' });
      megvan.add(szam);
    }
    if (uj.length) await sb('befizetesek', { method: 'POST', body: JSON.stringify(uj) });
    return { felveve: uj.length, osszeg: uj.reduce((a, x) => a + x.osszeg, 0), mar_volt: marVolt.length, kihagyva };
  },

  async szamlazando() {
    const [tan, orak, bef] = await Promise.all([
      sb('tanitvanyok?select=id,nev,szulo_nev,szulo_email,szamla_nev,szamla_irsz,szamla_varos,szamla_cim&order=nev'),
      sb('orak?select=tanitvany_id,statusz,fizetos,ar'),
      sb('befizetesek?select=*,tanitvanyok(nev,szamla_nev,szamla_irsz,szamla_varos,szamla_cim,szulo_email)&order=datum'),
    ]);
    const e = egyenlegek(orak, bef);
    return {
      szamlazatlan: bef.filter((x) => !x.szamlazva),
      tartozasok: tan.map((t) => Object.assign({}, t, { _e: e[t.id] })).filter((t) => t._e && t._e.egyenleg < 0),
    };
  },

  /* --- fiókok --- */
  // regisztrált felhasználók + a teljes haladás-napló, mindig frissen (a szűrés a böngészőben történik)
  /* Matekozz Milóval! app – névtelen használati statisztika (Supabase app_analytics_summary RPC, 0009 migráció). */
  async app_statisztika(b) {
    const nap = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
    const ma = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });
    const ig = nap(b.ig) || ma;
    const tol = nap(b.tol) || new Date(Date.parse(ig) - 29 * 864e5).toISOString().slice(0, 10);
    if (tol > ig) throw hiba('A kezdő dátum nem lehet a záró után.');
    try {
      return await sb('rpc/app_analytics_summary', { method: 'POST', body: JSON.stringify({ p_from: tol, p_to: ig }) });
    } catch (e) {
      if (/app_analytics_summary|PGRST202|42883/.test(e.message)) throw hiba('Az analitika még nincs telepítve: futtasd a 0009_analytics.sql migrációt a Supabase SQL Editorban.');
      throw e;
    }
  },

  async felhasznalok() {
    const fejlec = kulcsFejlec();
    const users = [];
    for (let page = 1; page <= 50; page++) {
      const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=${page}&per_page=1000`, { headers: fejlec });
      if (!r.ok) throw new Error(`auth users ${r.status}`);
      const j = await r.json();
      const l = j.users || [];
      users.push(...l);
      if (l.length < 1000) break;
    }
    const lapoz = async (ut) => {
      const ki = [];
      for (let off = 0; off < 200000; off += 1000) {
        const l = await sb(`${ut}&limit=1000&offset=${off}`);
        ki.push(...l);
        if (l.length < 1000) break;
      }
      return ki;
    };
    const [prof, prog, tan] = await Promise.all([
      lapoz('profiles?select=id,display_name,evfolyam&order=id').catch(() => []),
      lapoz('progress?select=user_id,item_key,status,score,updated_at&order=updated_at.desc,user_id,item_key'),
      sb('tanitvanyok?user_id=not.is.null&select=id,nev,user_id'),
    ]);
    const P = Object.fromEntries(prof.map((x) => [x.id, x]));
    const Tn = Object.fromEntries(tan.map((x) => [x.user_id, x]));
    const idx = {};
    const u = users.map((x, i) => {
      idx[x.id] = i;
      const m = x.user_metadata || {};
      const pr = P[x.id] || {};
      const t = Tn[x.id];
      return [x.id, x.email || '', pr.display_name || m.full_name || m.name || '', pr.evfolyam || '', x.created_at, x.last_sign_in_at || null, t ? t.id : null, t ? t.nev : null];
    });
    // tömör forma: [felhasználó-index, kulcs, pontszám, státusz, időpont]
    const p = prog.filter((x) => x.user_id in idx && (x.status === 'kesz' || x.score != null))
      .map((x) => [idx[x.user_id], x.item_key, x.score, x.status || '', x.updated_at]);
    return { users: u, progress: p, ido: new Date().toISOString() };
  },

  async fiok_keres(b) {
    const email = szoveg(b.email, 160); if (!email) throw hiba('Adj meg e-mail-címet.');
    const p = await sb(`profiles?email=ilike.${enc(email)}&select=*`);
    return { fiok: p[0] || null };
  },

  async fiok_osszekapcs(b) {
    if (!b._belso) throw hiba('A diákfelület még nincs kiadva, ezért most nem kötök össze fiókot.');
    const id = uuid(b.id), uid = uuid(b.user_id);
    if (!id || !uid) throw hiba('Hiányzó azonosító.');
    const marVan = await sb(`tanitvanyok?user_id=eq.${uid}&id=neq.${id}&select=nev`);
    if (marVan[0]) throw hiba(`Ez a fiók már ${marVan[0].nev} adatlapjához van kötve.`);
    const t = (await sb(`tanitvanyok?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ user_id: uid, updated_at: new Date().toISOString() }) }))[0];
    await T.tanitvanyJeloles(uid, true);
    return t;
  },

  async fiok_levalaszt(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const regi = (await sb(`tanitvanyok?id=eq.${id}&select=user_id`))[0];
    const t = (await sb(`tanitvanyok?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ user_id: null }) }))[0];
    if (regi && regi.user_id) await T.tanitvanyJeloles(regi.user_id, false);
    return t;
  },

  async fiok_meghivo(b) {
    throw hiba('A diákfelület még nincs kiadva, ezért most nem küldök meghívót és nem kötök össze fiókot.');
    const id = uuid(b.id); const email = szoveg(b.email, 160);
    if (!id || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw hiba('Érvényes e-mail-cím kell.');
    const meglevo = await sb(`profiles?email=ilike.${enc(email)}&select=id`);
    if (meglevo[0]) return M.fiok_osszekapcs({ id, user_id: meglevo[0].id }).then((t) => ({ tanitvany: t, mar_volt: true }));
    const t = (await sb(`tanitvanyok?id=eq.${id}&select=nev`))[0];
    const r = await fetch(`${SUPABASE_URL}/auth/v1/invite?redirect_to=${enc(ALAP_URL + '/')}`, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, kulcsFejlec()),
      body: JSON.stringify({ email, data: { full_name: t ? t.nev : '', meghivta: 'admin' } }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw hiba(`A meghívó nem ment ki: ${j.msg || j.message || j.error_description || r.status}`);
    const uid = j.id || (j.user && j.user.id);
    if (!uid) throw hiba('A meghívó elment, de nem jött vissza fiókazonosító.');
    const tan = await M.fiok_osszekapcs({ id, user_id: uid });
    return { tanitvany: tan, meghivo: true };
  },

  async haladas(b) {
    const uid = uuid(b.user_id); if (!uid) throw hiba('Nincs összekötött fiók.');
    return sb(`progress?user_id=eq.${uid}&select=item_key,status,score,attempts,updated_at&order=updated_at.desc&limit=2000`);
  },

  /* --- feladatkiadás (a diák felülete a 4. lépésben jön) --- */
  async kiadas_mentes(b) {
    const d = szur(b, KIADAS);
    if ('tanitvany_id' in d) d.tanitvany_id = uuid(d.tanitvany_id);
    d.updated_at = new Date().toISOString();
    const id = uuid(b.id);
    if (!id && (!d.tanitvany_id || !d.cim)) throw hiba('Tanítvány és cím kötelező.');
    const regi = id ? (await sb(`kiadasok?id=eq.${id}&select=statusz`))[0] : null;
    const k = id
      ? (await sb(`kiadasok?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(d) }))[0]
      : (await sb('kiadasok', { method: 'POST', body: JSON.stringify(d) }))[0];
    // értesítő a diáknak: új feladatnál és ha javítandóra állítod
    const tipus = !id ? 'uj' : (k.statusz === 'javitando' && regi && regi.statusz !== 'javitando' ? 'javitando' : (k.statusz === 'kesz' && regi && regi.statusz !== 'kesz' && b.ertesit ? 'kesz' : null));
    let ertesites = null;
    if (tipus && b.ertesit !== false && false) { // a diákfelület még nincs kiadva: a diák nem kap e-mailt a feladatokról
      const t = (await sb(`tanitvanyok?id=eq.${k.tanitvany_id}&select=nev,user_id,diak_email`))[0];
      const tanariFajl = (await sb(`beadas_fajlok?kiadas_id=eq.${k.id}&tanartol=is.true&select=id`)).length;
      try { ertesites = await T.ertesitDiak(t, Object.assign({}, k, { _tanari: tanariFajl }), tipus); } catch (e) { ertesites = { kuldve: false, ok: e.message.slice(0, 120) }; }
    }
    return Object.assign({}, k, { _ertesites: ertesites });
  },

  async fajl_link(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const f = (await sb(`beadas_fajlok?id=eq.${id}&select=utvonal`))[0];
    if (!f) throw hiba('Nincs ilyen fájl.');
    return { url: await T.letoltesiLink(f.utvonal, 3600) };
  },

  async kiadas_torles(b) {
    const id = uuid(b.id); if (!id) throw hiba('Hiányzó azonosító.');
    const fajlok = await sb(`beadas_fajlok?kiadas_id=eq.${id}&select=utvonal`);
    await T.fajlTorles(fajlok.map((f) => f.utvonal));
    await sb(`kiadasok?id=eq.${id}`, { method: 'DELETE' });
    return { ok: true };
  },
};

function budapestOffset(d) {
  // percben: mennyivel jár előrébb Budapest az UTC-nél az adott pillanatban
  const s = d.toLocaleString('en-US', { timeZone: 'Europe/Budapest', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const m = /(\d+)\/(\d+)\/(\d+),\s*(\d+):(\d+)/.exec(s);
  const helyi = Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4] % 24, +m[5]);
  return Math.round((helyi - Math.floor(d.getTime() / 60e3) * 60e3) / 60e3);
}

/* ---------- Google Naptár (egyirányú: admin → naptár) ----------
   Csak az adminban felvett órák kerülnek a naptárba (a régi naptárból importáltak – gcal_event_id – nem). */
async function naptarba(idk, mind) {
  if (!G.beallitva()) return { ok: 0, hibak: ['A Google Naptár nincs beállítva a Vercelen.'] };
  if (!idk.length) return { ok: 0 };
  let orak;
  try {
    // alapból csak az adminban felvett (vagy már a naptárban lévő) órák; „mind” esetén az importáltak is
    const szuro = mind ? '' : '&or=(gcal_event_id.is.null,naptar_id.not.is.null)';
    orak = await sb(`orak?id=in.(${idk.join(',')})${szuro}&select=*,tanitvanyok(id,nev,evfolyam,helyszin,meet_link,szulo_nev,szulo_telefon,szolgaltatasok(nev))`);
  } catch (e) { return { ok: 0, hibak: ['Adatbázis: ' + e.message.slice(0, 200)] }; }
  let ok = 0; const hibak = [];
  for (const o of orak) {
    try {
      const t = o.tanitvanyok;
      const r = await G.szinkronOra(o, t, t && t.szolgaltatasok && t.szolgaltatasok.nev);
      if (r && 'naptar_id' in r && r.naptar_id !== o.naptar_id) await sb(`orak?id=eq.${o.id}`, { method: 'PATCH', body: JSON.stringify({ naptar_id: r.naptar_id }) });
      ok++;
    } catch (e) { hibak.push(e.message.slice(0, 160)); }
  }
  return { ok, hibak: hibak.length ? [...new Set(hibak)] : undefined };
}
async function naptarbolTorol(lekerdezes) {
  if (!G.beallitva()) return;
  const l = await sb(lekerdezes).catch(() => []);
  for (const o of l) await G.torles(o.naptar_id).catch((e) => console.error('[naptar] törlés', e.message));
}

function hiba(uzenet) { const e = new Error(uzenet); e.sajat = true; return e; }

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, hiba: 'Csak POST.' }); }
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== 'object') return res.status(400).json({ ok: false, hiba: 'Hibás kérés.' });
  try {
    const u = await adminFelhasznalo(req);
    if (!u) return res.status(403).json({ ok: false, hiba: 'Nincs jogosultságod az admin felülethez.' });
    const fn = /^_/.test(String(b.muvelet)) ? null : M[b.muvelet];
    if (!fn) return res.status(400).json({ ok: false, hiba: 'Ismeretlen művelet.' });
    HIBAK = [];
    const adat = await fn(b);
    return res.status(200).json({ ok: true, adat, hibak: HIBAK.length ? HIBAK : undefined });
  } catch (e) {
    console.error('[admin]', b.muvelet, e.message);
    return res.status(e.utkozes ? 409 : (e.sajat ? 400 : 500)).json({ ok: false, utkozes: !!e.utkozes, hiba: e.sajat ? e.message : 'Szerverhiba: ' + e.message.slice(0, 200) });
  }
};
