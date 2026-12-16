/* Számlázási adatok szigorú ellenőrzése (az _ előtag miatt nem önálló végpont)
 *   - e-mail: formátum, gyakori elírások (gmial.com…), eldobható címek, a domain DNS-ben létezik és fogad levelet (MX)
 *   - név: legalább két szó, betűkből
 *   - irányítószám + település: a Magyar Posta hivatalos irányítószám-jegyzéke szerint (api/_irsz.json)
 *   - utca: Budapest, Debrecen, Győr, Miskolc, Pécs, Szeged esetén a Posta utcajegyzéke szerint (az irányítószámmal együtt),
 *     máshol az OpenStreetMap Nominatim címkeresőjével (a település + utca létezik-e); házszám kötelező
 * Ha a Nominatim nem elérhető (hálózati hiba / túlterhelés), a cím NEM blokkol, de a válaszban ellenorizve:false jelzi,
 * és az admin értesítőben megjelenik (CIM_KIESESNEL_ENGED). Szigorúbb működéshez állítsd false-ra.
 */
const dns = require('dns').promises;
const ADAT = require('./_irsz.json'); // { irsz: { '8500': ['Pápa'] }, utcak: { Budapest: { '1173': ['500 utca', …] } } }

const CIM_KIESESNEL_ENGED = true;
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const UA = 'papaimatek.hu cimellenorzes (papaimatek@gmail.com)';

const ekezetNelkul = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (s) => ekezetNelkul(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/* ---------- e-mail ---------- */
const ELDOBHATO = new Set(('mailinator.com guerrillamail.com guerrillamail.net sharklasers.com 10minutemail.com 10minutemail.net temp-mail.org '
  + 'tempmail.com tempmail.net tempmailo.com yopmail.com yopmail.fr yopmail.net trashmail.com trashmail.de getnada.com nada.email '
  + 'dispostable.com maildrop.cc mintemail.com throwawaymail.com fakeinbox.com emailondeck.com mohmal.com moakt.com tempr.email '
  + 'discard.email spamgourmet.com mailnesia.com mytemp.email burnermail.io inboxkitten.com tmail.ws tmpmail.org tmpmail.net '
  + 'emailfake.com crazymailing.com mail.tm mail.gw tempinbox.com spambox.us 33mail.com anonaddy.me guerrillamailblock.com '
  + 'grr.la pokemail.net spam4.me byom.de').split(/\s+/));
const ELIRAS = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.hu': 'gmail.com',
  'gmaill.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.con': 'gmail.com', 'gmal.com': 'gmail.com',
  'gmail.om': 'gmail.com', 'g-mail.com': 'gmail.com', 'gmeil.com': 'gmail.com',
  'freemial.hu': 'freemail.hu', 'fremail.hu': 'freemail.hu', 'freemail.com': 'freemail.hu', 'freemai.hu': 'freemail.hu',
  'citromial.hu': 'citromail.hu', 'citromail.com': 'citromail.hu',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmail.hu': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outlook.co': 'outlook.com', 'outloook.com': 'outlook.com', 'outlook.hu': 'outlook.com',
  'yaho.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'icloud.co': 'icloud.com', 'iclod.com': 'icloud.com',
};
// szigorú formátum: helyi rész latin betűk/számok/. _ % + - (nem kezdődhet/végződhet ponttal), domain címkék, betűs TLD
const EMAIL_RE = /^(?!\.)(?!.*\.\.)[A-Za-z0-9._%+-]{1,64}(?<!\.)@(?=.{4,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/;

const idokorlat = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('időtúllépés'), { code: 'ETIMEOUT' })), ms))]);
const DNS_CACHE = new Map();

async function domainFogadLevelet(domain) {
  if (DNS_CACHE.has(domain)) return DNS_CACHE.get(domain);
  let ered;
  try {
    const mx = await idokorlat(dns.resolveMx(domain), 4000);
    // „null MX” (RFC 7505: pont, prioritás 0) = a domain kifejezetten nem fogad levelet
    ered = mx.some((m) => m.exchange && m.exchange !== '.') ? 'ok' : 'nincs';
  } catch (e) {
    if (e.code === 'ENOTFOUND' || e.code === 'ENODATA' || e.code === 'ENONAME' || e.code === 'NXDOMAIN') {
      // MX nélkül az RFC szerint az A rekordra is mehet levél – de csak ha a domain egyáltalán létezik
      try { const a = await idokorlat(dns.resolve4(domain), 3000); ered = a.length ? 'ok' : 'nincs'; } catch (e2) { ered = (e2.code === 'ETIMEOUT' || e2.code === 'ESERVFAIL') ? 'ismeretlen' : 'nincs'; }
    } else ered = 'ismeretlen'; // DNS-hiba / időtúllépés: ezen ne bukjon el a foglalás
  }
  if (ered !== 'ismeretlen') DNS_CACHE.set(domain, ered);
  return ered;
}

// → { ok:true, email } vagy { ok:false, hiba }; mezo: pl. 'A szülő e-mail-címe' (az üzenet elejére)
async function emailEllenoriz(email, mezo) {
  const m = mezo || 'Az e-mail-cím';
  const e = String(email || '').trim();
  if (!EMAIL_RE.test(e)) return { ok: false, hiba: `${m} hibás formátumú: ${e || '(üres)'}.` };
  const domain = e.split('@')[1].toLowerCase();
  if (ELIRAS[domain]) return { ok: false, hiba: `${m} valószínűleg elírás: „${e}” – nem „@${ELIRAS[domain]}” a helyes?` };
  if (ELDOBHATO.has(domain)) return { ok: false, hiba: `${m} eldobható (ideiglenes) cím: ${e}. Kérlek, állandó e-mail-címet adj meg.` };
  const d = await domainFogadLevelet(domain);
  if (d === 'nincs') return { ok: false, hiba: `${m} nem létező címnek tűnik: a(z) „${domain}” domain nem fogad leveleket. Ellenőrizd: ${e}.` };
  return { ok: true, email: e };
}

/* ---------- név ---------- */
function nevEllenoriz(nev) {
  const n = String(nev || '').trim().replace(/\s+/g, ' ');
  const szavak = n.split(' ').filter((w) => /\p{L}{2,}/u.test(w));
  if (n.length < 5 || szavak.length < 2) return { ok: false, hiba: 'A számlázási névhez add meg a teljes nevet (vezeték- és keresztnév), vagy a cég teljes nevét.' };
  if (!/^[\p{L}0-9 .,'’&()\-]+$/u.test(n)) return { ok: false, hiba: 'A számlázási név nem tartalmazhat különleges karaktereket.' };
  if (/(.)\1{3,}/u.test(n.replace(/\s/g, ''))) return { ok: false, hiba: 'A számlázási név nem tűnik valódinak.' };
  return { ok: true, nev: n };
}

/* ---------- cím ---------- */
const TIPUS = {
  u: 'utca', ut: 'ut', utca: 'utca', krt: 'korut', korut: 'korut', ter: 'ter', tere: 'ter', sgt: 'sugarut', sugarut: 'sugarut',
  rkp: 'rakpart', rakpart: 'rakpart', stny: 'setany', setany: 'setany', ltp: 'lakotelep', lakotelep: 'lakotelep', koz: 'koz', sor: 'sor',
  fasor: 'fasor', dulo: 'dulo', tanya: 'tanya', telep: 'telep', liget: 'liget', lejto: 'lejto', lepcso: 'lepcso', park: 'park',
  pkt: 'park', setalo: 'setany', udvar: 'udvar', utja: 'utja', hrsz: 'hrsz', kert: 'kert', domb: 'domb', hegy: 'hegy', sziget: 'sziget',
  pf: 'pf', postafiok: 'pf', puszta: 'puszta', major: 'major', dulout: 'dulout', korond: 'korond', atjaro: 'atjaro', torony: 'torony',
};
const TIPUS_SZOK = new Set(Object.values(TIPUS));

// „Kossuth L. u. 12/A 3. em. 5.” → { nev: 'kossuth l', tipus: 'utca', hazszam: '12/a', ... }
function cimBont(cim) {
  const s = ekezetNelkul(cim).toLowerCase().replace(/\s+/g, ' ').trim();
  const m = /^(.*?[a-z][a-z.\- ]*?)\s*[,]?\s*(\d+[\s/\-]*[a-z]?(?:\s*[-/]\s*\d+[a-z]?)?)(?:[\s.,/].*)?$/.exec(s);
  if (!m) return null;
  const szavak = norm(m[1]).split(' ').filter(Boolean);
  if (!szavak.length) return null;
  let tipus = null;
  const utolso = szavak[szavak.length - 1];
  if (TIPUS[utolso]) { tipus = TIPUS[utolso]; szavak.pop(); }
  // „Fő u” mellett a „Fő utca” is lehet több szóban: „Petőfi Sándor utca”
  if (!szavak.length) return null;
  return { nev: szavak.join(' '), tipus, hazszam: m[2].replace(/\s+/g, '') };
}

// a felhasználó által írt utcanév egyezik-e a hivatalossal: azonos típus (ha mindkettőnél ismert), az első szó egyezik,
// a rövidebb név további szavai sorrendben a hosszabb név szavainak előtagjai („Kossuth L.” ~ „Kossuth Lajos”,
// „Petőfi Sándor utca” ~ OSM: „Petőfi utca”)
function reszSorozat(rovid, hosszu) {
  let i = 1;
  for (let k = 1; k < rovid.length; k++) {
    while (i < hosszu.length && !hosszu[i].startsWith(rovid[k])) i++;
    if (i >= hosszu.length) return false;
    i++;
  }
  return true;
}
function utcaEgyezik(be, hivatalos) {
  const h = norm(hivatalos).split(' ').filter(Boolean);
  let ht = null;
  if (h.length > 1 && TIPUS[h[h.length - 1]]) ht = TIPUS[h.pop()];
  if (be.tipus && ht && be.tipus !== ht) return false;
  const b = be.nev.split(' ');
  if (!h.length || b[0] !== h[0]) return false; // az első szónak (a név magjának) pontosan egyeznie kell
  return b.length <= h.length ? reszSorozat(b, h) : reszSorozat(h, b);
}

function telepulesEgyezik(be, hivatalos) {
  let b = norm(be);
  if (/^budapest\b/.test(b)) b = 'budapest'; // „Budapest XI.”, „Budapest, 11. kerület”
  return b === norm(hivatalos);
}

const NOM_CACHE = new Map();
let utolsoNom = 0;
async function nominatimKeres(params) {
  const kulcs = JSON.stringify(params);
  if (NOM_CACHE.has(kulcs)) return NOM_CACHE.get(kulcs);
  const var_ = Math.max(0, utolsoNom + 1100 - Date.now()); // legfeljebb 1 kérés / mp (a Nominatim használati szabálya)
  if (var_) await new Promise((r) => setTimeout(r, var_));
  utolsoNom = Date.now();
  const q = new URLSearchParams(Object.assign({ countrycodes: 'hu', format: 'jsonv2', addressdetails: '1', limit: '10', 'accept-language': 'hu' }, params));
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(`${NOMINATIM}?${q}`, { headers: { 'User-Agent': UA, Referer: 'https://www.papaimatek.hu/' }, signal: ctl.signal });
    if (!r.ok) throw new Error(`Nominatim ${r.status}`);
    const l = await r.json();
    NOM_CACHE.set(kulcs, l);
    return l;
  } finally { clearTimeout(to); }
}

const NOM_TELEPULES = (a) => [a.city, a.town, a.village, a.municipality, a.hamlet, a.suburb && a.city ? null : a.suburb].filter(Boolean);
const NOM_UT = (x) => (x.address && (x.address.road || x.address.pedestrian || x.address.footway || x.address.square || x.address.residential || x.address.place)) || x.name;

// → { ok:true, irsz, varos (hivatalos), cim, ellenorizve:true|false } vagy { ok:false, hiba }
async function cimEllenoriz(irsz0, varos0, cim0) {
  const irsz = String(irsz0 || '').replace(/\s/g, '');
  if (!/^[1-9]\d{3}$/.test(irsz)) return { ok: false, hiba: 'Az irányítószám 4 számjegyű legyen.' };
  const telepulesek = ADAT.irsz[irsz];
  if (!telepulesek) return { ok: false, hiba: `A(z) ${irsz} irányítószám nem létezik a Magyar Posta jegyzéke szerint.` };
  const varos = telepulesek.find((t) => telepulesEgyezik(varos0, t));
  if (!varos) return { ok: false, hiba: `A(z) ${irsz} irányítószámhoz ${telepulesek.length > 1 ? 'ezek a települések tartoznak' : 'ez a település tartozik'}: ${telepulesek.join(', ')}. Ellenőrizd az irányítószámot vagy a település nevét.` };
  const cim = String(cim0 || '').trim().replace(/\s+/g, ' ');
  if (/\b(pf\.?|postafi[oó]k)\b/i.test(cim)) return { ok: false, hiba: 'Postafiók nem adható meg számlázási címként – add meg a lakcímet.' };
  if (/\bhrsz\b/i.test(ekezetNelkul(cim))) return { ok: true, irsz, varos, cim, ellenorizve: false, megjegyzes: 'helyrajzi számos cím – kézzel ellenőrizendő' };
  const b = cimBont(cim);
  if (!b) return { ok: false, hiba: 'Add meg az utcát és a házszámot is (pl. Fő utca 12.).' };
  if (b.nev.length < 2) return { ok: false, hiba: 'Az utca neve hiányzik vagy túl rövid.' };

  // 1) nagyvárosok: a Posta utcajegyzéke (utca + irányítószám együtt)
  const varosUtcak = ADAT.utcak[varos];
  if (varosUtcak) {
    const itt = (varosUtcak[irsz] || []).some((u) => utcaEgyezik(b, u));
    if (itt) return { ok: true, irsz, varos, cim, ellenorizve: true };
    const mashol = Object.keys(varosUtcak).filter((z) => varosUtcak[z].some((u) => utcaEgyezik(b, u)));
    if (mashol.length) return { ok: false, hiba: `Ez az utca ${varos} városban nem a(z) ${irsz}, hanem ${mashol.length > 3 ? 'más' : `a(z) ${mashol.join(' / ')}`} irányítószámhoz tartozik. Ellenőrizd az irányítószámot.` };
    return { ok: false, hiba: `A Magyar Posta jegyzéke szerint ${varos} városban nincs ilyen utca: „${cim}”. Ellenőrizd az utca nevét és típusát (utca, út, tér…).` };
  }

  // 2) minden más település: OpenStreetMap Nominatim
  try {
    const utca = `${b.nev}${b.tipus ? ` ${b.tipus}` : ''}`;
    const talal = (l) => l.find((x) => {
      const a = x.address || {};
      const tel = NOM_TELEPULES(a).some((t) => norm(t) === norm(varos));
      const ut = NOM_UT(x);
      return tel && ut && utcaEgyezik(b, ut);
    });
    // 1. teljes név; 2. csak a név magja (az OSM-ben a név gyakran rövidebb: „Petőfi utca” ↔ „Petőfi Sándor utca”)
    let jo = talal(await nominatimKeres({ street: utca, city: varos }));
    if (!jo) jo = talal(await nominatimKeres({ street: b.nev.split(' ')[0], city: varos }));
    if (jo) return { ok: true, irsz, varos, cim, ellenorizve: true };
    return { ok: false, hiba: `Nem találom ezt az utcát ${varos} településen: „${cim}”. Ellenőrizd az utca nevét és típusát (utca, út, tér, köz…). Ha biztosan helyes, hívj: +36 30 216 5768.` };
  } catch (e) {
    console.error('[szamla] Nominatim:', e.message);
    if (CIM_KIESESNEL_ENGED) return { ok: true, irsz, varos, cim, ellenorizve: false, megjegyzes: 'az utca létezését most nem sikerült ellenőrizni' };
    return { ok: false, hiba: 'A cím ellenőrzése most nem sikerült. Próbáld újra pár perc múlva.' };
  }
}

// mind együtt → { ok:true, adat:{ szamla_nev, szamla_irsz, szamla_varos, szamla_cim }, ellenorizve, megjegyzes } vagy { ok:false, hiba }
async function szamlaEllenoriz(d) {
  const n = nevEllenoriz(d.szamla_nev);
  if (!n.ok) return n;
  const c = await cimEllenoriz(d.szamla_irsz, d.szamla_varos, d.szamla_cim);
  if (!c.ok) return c;
  return { ok: true, adat: { szamla_nev: n.nev, szamla_irsz: c.irsz, szamla_varos: c.varos, szamla_cim: c.cim }, ellenorizve: c.ellenorizve, megjegyzes: c.megjegyzes };
}

module.exports = { emailEllenoriz, nevEllenoriz, cimEllenoriz, szamlaEllenoriz, cimBont, utcaEgyezik, telepulesEgyezik, norm };
