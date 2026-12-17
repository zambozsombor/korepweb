/*
 * Vercel serverless függvény: POST /api/jelentkezes – órafoglalás választott pontos időponttal, foglaló nélkül
 *   - új jelentkező: számlázási adatok és ÁSZF kell; az első óra 2026. december 17-től a szokásos óradíjjal fizetős
 *     (az ez előtt leadott jelentkezéseknél díjmentes marad – lásd F.elsoIngyenes)
 *   - visszatérő („már jártam órára”): csak MEGLÉVŐ tanítvány foglalhat – e-mail-cím vagy telefonszám (diáké vagy szülőé)
 *     alapján megkeressük az adatlapot; ha nincs találat, nincs foglalás. A nevet, az osztályt és a megerősítő címet
 *     az adatlapról vesszük (nem az űrlapról): a megerősítés a nyilvántartott szülői címre megy. Az óra fizetős.
 *   - POST { muvelet: 'keres', azonosito, diak_nev? } → { ok, talalt, tobb?, nincs_cim?, osztaly?, cimzett? } (az űrlap 1. lépése)
 * Mindig e-mailes megerősítés kell: 18 év alatt a szülőtől, nagykorú diáknál tőle magától; a megerősítéskor az óra díját
 * online, előre kell kifizetni (lásd /api/foglalas). Az e-mail-címeket (formátum, elírás, eldobható cím, DNS/MX) és az új
 * jelentkező számlázási adatait (név, Posta-irányítószám + település, utca létezése) szigorúan ellenőrizzük.
 * Az időpont 24 óráig foglalt; a linket a /api/foglalas dolgozza fel.
 * A válasz: { ok, cimzett, szulo }
 *
 * Környezeti változók: SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, JELENTKEZES_FROM, (JELENTKEZES_TO)
 */
const K = require('./_8het-kozos');
const F = require('./_foglalas-kozos');
const T = require('./_tanitvany-kozos');
const S = require('./_szamla-ellenorzes');
const ENGEDETT = ['https://www.papaimatek.hu', 'https://papaimatek.hu'];
const KI = { szulo: 'szülő (a gyermeke nevében)', diak: 'diák (a saját nevében)' };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max) : '');
const esc = K.esc;

const nevNorm = (v) => String(v || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
function ellenoriz(b) {
  const osztaly = Number(b.osztaly);
  const d = {
    ki: str(b.ki, 10),
    nev: str(b.nev, 120),
    telefon: str(b.telefon, 40),
    email: str(b.email, 160),
    osztaly: Number.isInteger(osztaly) ? osztaly : 0,
    helyszin: str(b.helyszin, 12),
    kezdes: str(b.kezdes, 40),
    forras: str(b.forras, 200),
    diak_nev: str(b.diak_nev, 120),
    nagykoru: b.nagykoru === true,
    visszatero: b.visszatero === true,
    szulo_nev: str(b.szulo_nev, 120),
    szulo_email: str(b.szulo_email, 160),
    diak_email: str(b.diak_email, 160),
    felvetel: b.felvetel === true,
    szamla_nev: str(b.szamla_nev, 160),
    szamla_irsz: str(b.szamla_irsz, 10),
    szamla_varos: str(b.szamla_varos, 80),
    szamla_cim: str(b.szamla_cim, 200),
  };
  if (d.ki === 'szulo') { d.nagykoru = false; d.szulo_nev = d.nev; d.szulo_email = d.email; }
  if (d.ki === 'diak') d.diak_email = d.email;
  if (d.helyszin !== 'online') { d.felvetel = false; if (d.ki === 'szulo') d.diak_email = ''; }
  // nagykorú (szülő nélküli) jelentkezés csak 11–12. osztályosnak: különben a szülő adatai kötelezők
  if (d.ki === 'diak' && d.nagykoru && d.osztaly !== 11 && d.osztaly !== 12) d.nagykoru = false;
  if (d.ki === 'diak') { d.diak_nev = d.nev; if (d.nagykoru) { d.szulo_nev = ''; d.szulo_email = ''; } }
  const hibak = [];
  if (!KI[d.ki]) hibak.push('ki jelentkezik');
  if (d.nev.length < 2) hibak.push('név');
  if (!d.visszatero && d.telefon.replace(/\D/g, '').length < 8) hibak.push('telefonszám');
  if (!EMAIL.test(d.email)) hibak.push('e-mail-cím');
  if (d.osztaly < 4 || d.osztaly > 12) hibak.push('osztály');
  if (!F.HELY_ROVID[d.helyszin]) hibak.push('helyszín');
  if (!Date.parse(d.kezdes)) hibak.push('időpont');
  if (d.ki === 'szulo' && d.diak_nev.length < 2) hibak.push('a gyermek neve');
  else if (d.ki === 'szulo' && nevNorm(d.diak_nev) === nevNorm(d.nev)) hibak.push('a gyermek neve (nem egyezhet a szülőével)');
  if (d.ki === 'szulo' && d.diak_email && d.diak_email.toLowerCase() === d.email.toLowerCase()) hibak.push('a gyermek e-mail-címe (a szülőétől eltérő legyen)');
  // online óra: a Meet-meghívót a diák e-mail-címére küldöm – szülői jelentkezésnél ezt külön meg kell adni
  if (d.ki === 'szulo' && d.helyszin === 'online' && !EMAIL.test(d.diak_email)) hibak.push('a gyermek e-mail-címe (ide küldöm az online óra linkjét)');
  if (d.ki === 'diak' && !d.nagykoru) {
    if (d.szulo_nev.length < 2) hibak.push('a szülő neve');
    else if (nevNorm(d.szulo_nev) === nevNorm(d.nev)) hibak.push('a szülő neve (nem egyezhet a diákéval)');
    if (!EMAIL.test(d.szulo_email)) hibak.push('a szülő e-mail-címe');
    else if (d.szulo_email.toLowerCase() === d.email.toLowerCase()) hibak.push('a szülő e-mail-címe (a sajátodtól eltérő legyen)');
  }
  if (!d.visszatero) {
    if (d.szamla_nev.length < 2) hibak.push('számlázási név');
    if (!/^\d{4}$/.test(d.szamla_irsz)) hibak.push('irányítószám');
    if (d.szamla_varos.length < 2) hibak.push('település');
    if (d.szamla_cim.length < 3) hibak.push('utca, házszám');
    if (b.aszf !== true) hibak.push('a feltételek elfogadása');
    // aki maga fizet (szülő vagy nagykorú diák), az űrlapon azonnal fizet: az elállási nyilatkozat itt kell
    if ((d.ki === 'szulo' || d.nagykoru) && b.elallas !== true) hibak.push('a kezdésre vonatkozó nyilatkozat (elállási jog)');
  } else { d.szamla_nev = ''; d.szamla_irsz = ''; d.szamla_varos = ''; d.szamla_cim = ''; }
  return { d, hibak };
}

// visszatérő diák: minden adat a meglévő adatlapról; ha nincs találat, nem foglalhat
async function visszateroAdatok(b) {
  const d = { visszatero: true, helyszin: str(b.helyszin, 12), kezdes: str(b.kezdes, 40), forras: str(b.forras, 200), szamla_nev: '', szamla_irsz: '', szamla_varos: '', szamla_cim: '' };
  if (!F.HELY_ROVID[d.helyszin]) return { hiba: 'Hiányzó vagy hibás adat: helyszín.' };
  if (!Date.parse(d.kezdes)) return { hiba: 'Hiányzó vagy hibás adat: időpont.' };
  const r = await F.tanitvanyAzonositora(str(b.azonosito, 160), str(b.diak_nev, 120));
  if (r.ervenytelen) return { hiba: 'Adj meg egy érvényes e-mail-címet vagy telefonszámot.' };
  if (!r.talalt) return { hiba: 'Ezzel az elérhetőséggel nem találtalak a diákjaim között, ezért visszatérőként nem tudsz foglalni. Ha még nem jártál nálam órán, válaszd az „Először jelentkezem” lehetőséget.' };
  if (r.tobb) return { hiba: 'Ehhez az elérhetőséghez több diák is tartozik: add meg a diák teljes nevét úgy, ahogy nálam szerepel.' };
  const c = F.visszateroCimzett(r.tan);
  if (!c) return { hiba: 'A nyilvántartásodban nincs szülői e-mail-cím, amelyre a megerősítést küldhetném. Kérlek, hívj (+36 30 216 5768) vagy írj (papaimatek@gmail.com), és rendezzük.' };
  d.felvetel = d.helyszin === 'online' && b.felvetel === true;
  d.diak_email = d.helyszin === 'online' ? (r.tan.diak_email || '') : '';
  Object.assign(d, { tan: r.tan, ki: c.ki, nev: c.nev, email: c.email, telefon: c.telefon, osztaly: F.tanitvanyOsztaly(r.tan), diak_nev: r.tan.nev,
    nagykoru: c.ki === 'diak', szulo_nev: c.ki === 'szulo' ? c.nev : '', szulo_email: c.ki === 'szulo' ? c.email : '' });
  return { d };
}

function sorok(d) {
  const s = [['Típus', d.visszatero ? `visszatérő diák${d.tan ? ` (adatlap: ${d.tan.nev})` : ' – NINCS meglévő adatlap ezzel az e-mail-címmel'}` : 'új jelentkező (fizetős első óra, előre fizetve)'],
    ['Jelentkező', KI[d.ki]], [d.ki === 'szulo' ? 'Szülő neve' : 'Diák neve', d.nev]];
  if (d.ki === 'szulo') s.push(['A gyermek neve', d.diak_nev]);
  if (d.telefon) s.push(['Telefon', d.telefon]);
  s.push(['E-mail', d.email]);
  if (d.ki === 'diak') s.push(d.nagykoru ? ['Életkor', 'nagykorú (18+)'] : ['Szülő', `${d.szulo_nev} <${d.szulo_email}>`]);
  s.push(
    [d.ki === 'szulo' ? 'A gyermek osztálya' : 'Osztály', `${d.osztaly}. osztály`],
    [d.visszatero ? 'Óra' : 'Első óra', `${F.mikor(d.kezdes)} (${d.perc} perc)`],
    ['Helyszín', F.HELY[d.helyszin]],
    ...(d.helyszin === 'online' ? [['Meet-meghívó ide', d.diak_email || `${d.email} (nincs külön diák-cím)`]] : []),
    ...(d.felvetel ? [['Órafelvétel', `kéri (+${F.FELVETEL_FT} Ft)`]] : []),
    ['Díj', d.dij ? `${d.dij.toLocaleString('hu-HU')} Ft – a megerősítéskor online fizetendő` : '–'],
  );
  if (d.szamla_nev) s.push(['Számlázás', `${d.szamla_nev}, ${d.szamla_irsz} ${d.szamla_varos}, ${d.szamla_cim}`]);
  return s;
}

function ertesitoLevel(d, azonnal) {
  const s = sorok(d);
  const td = 'border-bottom:1px solid #E6E9E2';
  const allapot = azonnal ? `A jelentkező most a Stripe-fizetőoldalon van; az időpont 40 percig foglalt. Sikeres fizetéskor „✅ … megerősítve” levelet kapsz, ha nem fizet, az időpont felszabadul.` : `${d.cimzett.szulo ? 'A szülő' : 'A diák'} (${d.cimzett.email}) megkapta a megerősítő linket; az időpont 24 óráig foglalt. A foglalás az óra díjának online kifizetésével válik véglegessé – ekkor „✅ … megerősítve” levelet kapsz.`;
  return {
    from: K.FELADO(), to: [K.CIMZETT()], reply_to: d.email,
    subject: `${d.visszatero ? 'Új órafoglalás (visszatérő)' : 'Új jelentkezés'}: ${d.diak_nev || d.nev} – ${F.mikor(d.kezdes)} (${F.HELY_ROVID[d.helyszin]})`,
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1D2733">
<h2 style="margin:0 0 12px;color:#1F7A6E">Új jelentkezés – papaimatek.hu</h2>
<table cellpadding="7" style="border-collapse:collapse">${s.map(([k, v]) => `<tr><td style="vertical-align:top;color:#5B6672;white-space:nowrap;${td}"><b>${esc(k)}</b></td><td style="${td}">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>
<p style="margin-top:16px">${esc(allapot)}</p>
<p>${d.telefon ? `<a href="tel:${esc(d.telefon.replace(/[^\d+]/g, ''))}">Hívás: ${esc(d.telefon)}</a> · ` : ''}Ha válaszolsz erre a levélre, a jelentkezőnek megy.</p></div>`,
    text: `${s.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${allapot}`,
  };
}

// a kiskorú diák visszaigazolása (a szülő külön levelet kap a megerősítéshez)
function diakLevel(d) {
  return {
    from: K.FELADO(), to: [d.email], reply_to: K.CIMZETT(), subject: 'Megkaptam a jelentkezést – papaimatek.hu',
    html: T.sablon({
      elonezet: `Az időpontot 24 órára lefoglaltam: ${F.mikor(d.kezdes)}.`,
      felirat: 'JELENTKEZÉS', cim: d.visszatero ? 'Megkaptam a foglalásod' : 'Megkaptam a jelentkezésed',
      belso: `<p style="margin:0 0 12px">Szia ${esc(F.keresztnev(d.nev))}!</p>`
        + `<p style="margin:0 0 12px">${d.visszatero ? 'Köszönöm a foglalást.' : 'Köszönöm, hogy jelentkeztél.'} Az ${d.visszatero ? 'órád' : 'első órád'} időpontját 24 órára lefoglaltam: <b>${esc(F.mikor(d.kezdes))}</b> (${esc(F.HELY[d.helyszin])}).</p>`
        + `<p style="margin:0 0 12px">A foglalást a szüleid erősítik meg, és ők fizetik ki online az óra díját: ${esc(d.cimzett.nev || 'a szülőd')} (${esc(d.cimzett.email)}) most kapott tőlem egy e-mailt. Ha 24 órán belül nem erősítik meg, az időpont felszabadul.</p>`
        + `<p style="margin:0">Üdvözlettel:<br>Zámbó Zsombor</p>`,
    }),
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, hiba: 'Csak POST kérés engedélyezett.' }); }
  const origin = req.headers.origin || '';
  const elonezet = /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin);
  if (origin && !ENGEDETT.includes(origin) && !elonezet) return res.status(403).json({ ok: false, hiba: 'Nem engedélyezett forrás.' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== 'object') return res.status(400).json({ ok: false, hiba: 'Hibás kérés.' });

  // spamszűrés: rejtett mező kitöltve, vagy 4 mp-en belül beküldve → csendben „sikeres”
  if (str(b.weboldal, 200) || (Number(b.eltelt_ms) > 0 && Number(b.eltelt_ms) < 4000)) return res.status(200).json({ ok: true });

  // megszakított azonnali fizetés: az időpont azonnal felszabadul (a token a Stripe visszairányító linkjéből jön)
  if (b.muvelet === 'megszakit') {
    try {
      const t = str(b.t, 100);
      if (!/^[A-Za-z0-9_-]{20,80}$/.test(t)) return res.status(400).json({ ok: false });
      const j = (await K.supabase(`jelentkezesek?token_hash=eq.${F.tokenHash(t)}&statusz=eq.megerositesre_var&select=id,stripe_session_id,fizetes_statusz`, { method: 'GET' }))[0];
      if (j && j.fizetes_statusz !== 'fizetve') {
        if (j.stripe_session_id) await K.stripe(`checkout/sessions/${encodeURIComponent(j.stripe_session_id)}/expire`, {}).catch(() => {});
        await K.supabase(`jelentkezesek?id=eq.${j.id}&statusz=eq.megerositesre_var`, { method: 'PATCH', body: JSON.stringify({ statusz: 'lejart', token_hash: null, fizetes_statusz: null }) });
      }
      return res.status(200).json({ ok: true });
    } catch (e) { console.error('[jelentkezes] megszakítás:', e.message); return res.status(200).json({ ok: true }); }
  }

  // visszatérő diák keresése (az űrlap 1. lépése): csak azt áruljuk el, van-e találat, és hova megy a megerősítés (takarva)
  if (b.muvelet === 'keres') {
    try {
      const r = await F.tanitvanyAzonositora(str(b.azonosito, 160), str(b.diak_nev, 120));
      if (r.ervenytelen) return res.status(400).json({ ok: false, hiba: 'Adj meg egy érvényes e-mail-címet vagy telefonszámot.' });
      if (!r.talalt) return res.status(200).json({ ok: true, talalt: false });
      if (r.tobb) return res.status(200).json({ ok: true, talalt: true, tobb: true });
      const c = F.visszateroCimzett(r.tan);
      if (!c) return res.status(200).json({ ok: true, talalt: true, nincs_cim: true });
      return res.status(200).json({ ok: true, talalt: true, osztaly: F.tanitvanyOsztaly(r.tan), cimzett: F.takar(c.email), szulo: c.ki === 'szulo' });
    } catch (e) {
      console.error('[jelentkezes] keresés:', e.message);
      return res.status(502).json({ ok: false, hiba: 'A keresés most nem sikerült. Próbáld újra pár perc múlva.' });
    }
  }

  let d;
  let cimEllenorizve = null;
  if (b.visszatero === true) {
    let r;
    try { r = await visszateroAdatok(b); } catch (e) { console.error('[jelentkezes] visszatérő:', e.message); return res.status(502).json({ ok: false, hiba: 'A foglalást most nem sikerült elküldeni.' }); }
    if (r.hiba) return res.status(400).json({ ok: false, hiba: r.hiba });
    d = r.d;
  } else {
    const e = ellenoriz(b);
    if (e.hibak.length) return res.status(400).json({ ok: false, hiba: `Hiányzó vagy hibás adat: ${e.hibak.join(', ')}.` });
    d = e.d;
    // szigorú ellenőrzés: valódi (levelet fogadó) e-mail-címek, létező számlázási cím
    try {
      const em = await S.emailEllenoriz(d.email, 'A megadott e-mail-cím');
      if (!em.ok) return res.status(400).json({ ok: false, mezo: 'email', hiba: em.hiba });
      if (d.ki === 'szulo' && d.diak_email && d.diak_email.toLowerCase() !== d.email.toLowerCase()) {
        const ed2 = await S.emailEllenoriz(d.diak_email, 'A gyermek e-mail-címe');
        if (!ed2.ok) return res.status(400).json({ ok: false, mezo: 'diak_email', hiba: ed2.hiba });
      }
      if (d.szulo_email && d.szulo_email.toLowerCase() !== d.email.toLowerCase()) {
        const es = await S.emailEllenoriz(d.szulo_email, 'A szülő e-mail-címe');
        if (!es.ok) return res.status(400).json({ ok: false, mezo: 'szulo_email', hiba: es.hiba });
      }
      const sz = await S.szamlaEllenoriz(d);
      if (!sz.ok) return res.status(400).json({ ok: false, mezo: 'szamla', hiba: sz.hiba });
      Object.assign(d, sz.adat);
      cimEllenorizve = sz.ellenorizve !== false;
    } catch (x) {
      console.error('[jelentkezes] ellenőrzés:', x.message);
      return res.status(502).json({ ok: false, hiba: 'Az adatok ellenőrzése most nem sikerült. Próbáld újra pár perc múlva.' });
    }
  }

  try {
    d.perc = await F.percOsztalyra(d.osztaly);
    d.kezdes = new Date(Date.parse(d.kezdes)).toISOString();
    if (!(await F.szabadE(d.helyszin, d.perc, d.kezdes))) return res.status(409).json({ ok: false, foglalt: true, hiba: 'Ez az időpont közben foglalt lett. Kérlek, válassz másikat.' });
    // az óra díja (a megerősítéskor ezt kell online kifizetni)
    d.dij = await F.jelentkezesDij({ tanitvany_id: d.tan ? d.tan.id : null, osztaly: d.osztaly });
    if (d.dij && d.felvetel) d.dij += F.FELVETEL_FT; // online óra felvétele kérésre
    if (!d.dij) {
      console.error('[jelentkezes] nincs óradíj', d.osztaly, d.tan && d.tan.id);
      return res.status(502).json({ ok: false, hiba: 'Ehhez az órához most nem tudok díjat számolni, ezért online nem foglalható. Kérlek, hívj (+36 30 216 5768) vagy írj (papaimatek@gmail.com).' });
    }

    const most = new Date();
    const token = F.ujToken();
    // azonnali fizetés: szülő vagy nagykorú diák új jelentkezése → nincs megerősítő levél, egyből a Stripe-fizetőoldal jön;
    // az időpont 40 percig foglalt (a Stripe-munkamenet 31 perc alatt lejár). Kiskorú diák és visszatérő: a szülő a levélben fizet.
    const azonnal = !d.visszatero && (d.ki === 'szulo' || d.nagykoru);
    const lejar = azonnal ? new Date(most.getTime() + 40 * 60e3)
      : new Date(Math.min(most.getTime() + F.MEGEROSITES_ORA * 3600e3, Date.parse(d.kezdes) - 3600e3));
    const sor = {
      ki: d.ki, nev: d.nev, telefon: d.telefon, email: d.email, osztaly: d.osztaly, helyszin: d.helyszin, idopontok: [], forras: d.forras || null,
      diak_nev: d.diak_nev, nagykoru: d.nagykoru, szulo_nev: d.szulo_nev || null, szulo_email: d.szulo_email || null,
      szamla_nev: d.szamla_nev || null, szamla_irsz: d.szamla_irsz || null, szamla_varos: d.szamla_varos || null, szamla_cim: d.szamla_cim || null,
      aszf_elfogadva_at: d.visszatero ? null : most.toISOString(), statusz: 'megerositesre_var',
      elso_ora_kezdes: d.kezdes, elso_ora_perc: d.perc, token_hash: F.tokenHash(token), token_lejar: lejar.toISOString(),
      ora_dij: d.dij,
    };
    if (d.diak_email) sor.diak_email = d.diak_email;
    if (d.felvetel) sor.felvetel = true;
    if (cimEllenorizve !== null) sor.cim_ellenorizve = cimEllenorizve;
    // a visszatero oszlop csak akkor kerül a sorba, ha igaz (így az SQL-migráció előtt is működnek az új jelentkezések)
    if (d.visszatero) Object.assign(sor, { visszatero: true, tanitvany_id: d.tan.id });
    d.cimzett = F.cimzett(sor);
    let j;
    try { j = (await K.supabase('jelentkezesek', { method: 'POST', body: JSON.stringify(sor) }))[0]; } catch (e) {
      if (/visszatero/.test(e.message)) console.error('[jelentkezes] HIÁNYZIK A visszatero OSZLOP – futtasd le a 2026-12-foglalo-nelkul.sql-t!');
      if (/ora_dij|cim_ellenorizve/.test(e.message)) console.error('[jelentkezes] HIÁNYZIK AZ ora_dij / cim_ellenorizve OSZLOP – futtasd le a 0023_elore_fizetes.sql-t!');
      if (/diak_email|felvetel/.test(e.message)) console.error('[jelentkezes] HIÁNYZIK A diak_email / felvetel OSZLOP – futtasd le a 0024_online_ora.sql-t!');
      throw e;
    }

    // párhuzamos foglalás ellen: ha közben valaki más (korábbi azonosítóval) ugyanide foglalt, ez visszalép
    const t0 = Date.parse(d.kezdes), t1 = t0 + d.perc * 60e3, sz = F.SZUNET_PERC * 60e3;
    const utkozo = (await F.foglaltSavok(t0, t1, j.id)).some((x) => !(x.ok === 'tartas' && x.id > j.id) && t0 < x.e + sz && t1 > x.s - sz);
    if (utkozo) {
      await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify({ statusz: 'lejart', token_hash: null }) }).catch(() => {});
      return res.status(409).json({ ok: false, foglalt: true, hiba: 'Ezt az időpontot közben valaki lefoglalta. Kérlek, válassz másikat.' });
    }

    if (azonnal) {
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 60) || null;
      const hozza = { megerositve_at: most.toISOString(), megerosito_ip: ip, elallas_beleegyezes_at: most.toISOString() };
      await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify(hozza) });
      let url;
      try { url = await F.fizetesInditas(Object.assign({}, j, hozza), d.dij, { cancel_url: `https://www.papaimatek.hu/jelentkezes.html?fizetes=megszakitva#t=${token}` }); } catch (e) {
        console.error('[jelentkezes] Stripe:', e.message);
        await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify({ statusz: 'lejart', token_hash: null }) }).catch(() => {});
        return res.status(502).json({ ok: false, hiba: 'A fizetőoldalt most nem sikerült megnyitni. Próbáld újra pár perc múlva.' });
      }
      await K.level(ertesitoLevel(d, true)).catch((e) => console.error('[jelentkezes] értesítő:', e.message));
      return res.status(200).json({ ok: true, fizetes_url: url });
    }

    try { await F.megerositoLevel(j, token); } catch (e) {
      // ha a megerősítő levél nem ment ki, az időpontot nem tartjuk le
      console.error('[jelentkezes] megerősítő levél:', e.message);
      await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify({ statusz: 'lejart', token_hash: null }) }).catch(() => {});
      return res.status(502).json({ ok: false, hiba: 'Nem sikerült elküldeni a megerősítő e-mailt. Ellenőrizd a megadott e-mail-címeket, és próbáld újra.' });
    }
    await K.level(ertesitoLevel(d)).catch((e) => console.error('[jelentkezes] értesítő:', e.message));
    if (d.ki === 'diak' && !d.nagykoru) await K.level(diakLevel(d)).catch((e) => console.error('[jelentkezes] diák-visszaigazolás:', e.message));
    // a nyilvántartott (nem a jelentkező által beírt) szülői címet csak takarva mutatjuk
    const beirt = (d.visszatero ? [str(b.azonosito, 160)] : [d.email, str(b.szulo_email, 160)]).map((x) => x.toLowerCase());
    const cim = beirt.includes(String(d.cimzett.email).toLowerCase()) ? d.cimzett.email : String(d.cimzett.email).replace(/^(.{2})[^@]*(@.*)$/, '$1…$2');
    return res.status(200).json({ ok: true, cimzett: cim, szulo: d.cimzett.szulo });
  } catch (e) {
    console.error('[jelentkezes]', e.message);
    return res.status(502).json({ ok: false, hiba: 'A jelentkezést most nem sikerült elküldeni.' });
  }
};
