/* Közös segédek az egyéni órák foglalásához: szülői/saját megerősítés, foglaló, 24 órás lemondási szabály
   (az _ előtag miatt nem önálló végpont) */
const crypto = require('crypto');
const K = require('./_8het-kozos.js');
const T = require('./_tanitvany-kozos.js');
const G = require('./_gcal.js');

const PROGRAM = 'foglalo-egyeni';          // a Stripe-munkamenet metadata.program értéke
const FOGLALO_FT = 2000;                    // az első óra foglalója (az óra után visszajár)
const LEMONDASI_HATAR_ORA = 24;             // ennyi órával előtte még díjmentes a lemondás
// a 24 órán belüli lemondás ettől az időponttól díjköteles (a meglévő tanítványok 15 napos előzetes értesítése miatt)
const DIJ_TOL = '2026-12-17T00:00:00+01:00';
const MEGEROSITES_ORA = 24;                 // ennyi ideig él a megerősítő link
const ALAP_URL = T.ALAP_URL;
const ASZF_URL = `${ALAP_URL}/aszf-orak.html`;
const HELY = { szemelyes: 'személyesen, Pápán', online: 'online, Google Meeten' };
const TAN_HELY = { szemelyes: 'papa', online: 'online' };

const esc = K.esc;
const ujToken = () => crypto.randomBytes(24).toString('base64url');
const tokenHash = (t) => crypto.createHash('sha256').update(String(t || '')).digest('hex');
const dijKoteles = (most) => (most || Date.now()) >= Date.parse(DIJ_TOL);
const hatarIdo = (kezdes) => new Date(Date.parse(kezdes) - LEMONDASI_HATAR_ORA * 3600e3).toISOString();
const ft = (n) => `${Math.round(n || 0).toLocaleString('hu-HU')} Ft`;

function mikor(x) {
  return new Date(x).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' });
}

// kinek megy a megerősítő levél: kiskorúnál mindig a szülőnek
function cimzett(j) {
  if (j.ki === 'szulo') return { nev: j.nev, email: j.email, szulo: true };
  if (j.nagykoru) return { nev: j.nev, email: j.email, szulo: false };
  return { nev: j.szulo_nev, email: j.szulo_email, szulo: true };
}
const diakNev = (j) => j.diak_nev || (j.ki === 'diak' ? j.nev : '') || 'a diák';
const keresztnev = (nev) => { const n = String(nev || '').trim().split(/\s+/); return n.length > 1 ? n.slice(1).join(' ') : n[0] || ''; };
const p = (html) => `<p style="margin:0 0 12px">${html}</p>`;
const doboz = (html, szin) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 4px"><tr><td style="background:#F6F5EF;border-left:4px solid ${szin || '#1F6F64'};border-radius:0 12px 12px 0;padding:14px 18px;font-family:'Alegreya Sans',Arial,sans-serif;font-size:17px;line-height:1.5;color:#1D2733">${html}</td></tr></table>`;

function oraAdatok(kezdes, perc, helyszin, link) {
  return `<b>Időpont:</b> ${esc(mikor(kezdes))} (${perc || 60} perc)<br><b>Helyszín:</b> ${esc(HELY[helyszin] || helyszin || '–')}${link ? `<br><b>Óralink:</b> <a href="${esc(link)}">${esc(link)}</a>` : ''}`;
}

/* ---------- naptárfájl (.ics) ---------- */
function ics({ uid, kezdes, perc, cim, hely, leiras }) {
  const f = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const e = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
  const vege = Date.parse(kezdes) + (perc || 60) * 60e3;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//papaimatek.hu//Orafoglalas//HU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${uid}@papaimatek.hu`, `DTSTAMP:${f(Date.now())}`, `DTSTART:${f(kezdes)}`, `DTEND:${f(vege)}`,
    `SUMMARY:${e(cim)}`, `LOCATION:${e(hely)}`, `DESCRIPTION:${e(leiras)}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${e(cim)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

/* ---------- levelek ---------- */
// 1) megerősítés + foglaló (a szülőnek, nagykorú diáknál a diáknak)
async function megerositoLevel(j, token) {
  const c = cimzett(j);
  const link = `${ALAP_URL}/foglalas.html#t=${token}`;
  const kinek = c.szulo ? `${diakNev(j)} első matekórájának` : 'az első matekórája';
  const html = T.sablon({
    elonezet: `Kérem, erősítse meg ${kinek} időpontját ${mikor(j.token_lejar)}-ig.`,
    felirat: 'ELSŐ ÓRA – MEGERŐSÍTÉS', cim: 'Megerősítés és foglaló',
    belso: p(`Kedves ${esc(c.nev)}!`)
      + p(c.szulo ? `${esc(diakNev(j))} jelentkezett hozzám matekórára. Az első óra időpontját lefoglaltam:` : 'Lefoglaltam az első órája időpontját:')
      + doboz(oraAdatok(j.elso_ora_kezdes, j.elso_ora_perc, j.helyszin, j.meet_link), '#FFC21A')
      + p(`<br>Az első óra ingyenes. A foglalás véglegesítéséhez kérem, a lenti gombbal fogadja el a feltételeket, és fizessen be <b>${ft(FOGLALO_FT)} foglalót</b> bankkártyával. <b>Ha ${c.szulo ? esc(diakNev(j)) : 'Ön'} megjelenik az órán, a foglalót az óra után visszautalom.</b> Meg nem jelenés vagy 24 órán belüli lemondás esetén a foglaló nem jár vissza.`)
      + doboz(`<b>Lemondási szabály:</b> minden óra legkésőbb <b>24 órával a kezdése előtt</b> mondható le díjmentesen. Később lemondott vagy elmulasztott óra díját ki kell fizetni.`, '#C8432F')
      + p(`<br>A link <b>${esc(mikor(j.token_lejar))}</b>-ig érvényes; ha addig nincs megerősítés, az időpontot felszabadítom.`),
    gombUrl: link, gombSzoveg: 'Megerősítés és foglaló befizetése',
    labjegyzet: `A feltételek: <a href="${ASZF_URL}" style="color:#1F6F64">papaimatek.hu/aszf-orak.html</a> · Kérdés esetén válaszoljon erre a levélre, vagy hívjon: +36 30 216 5768.`,
  });
  await K.level({ from: K.FELADO(), to: [c.email], reply_to: K.CIMZETT(), subject: `Kérem, erősítse meg: első matekóra ${mikor(j.elso_ora_kezdes)}`, html });
  return c.email;
}

// 2) a foglalás végleges (a szülőnek/nagykorú diáknak, + a diáknak, ha más a címe)
async function veglegesLevel(j, ora) {
  const c = cimzett(j);
  const cimek = [c.email];
  if (j.ki === 'diak' && j.email && j.email.toLowerCase() !== String(c.email).toLowerCase()) cimek.push(j.email);
  const hatar = hatarIdo(ora.kezdes);
  const html = T.sablon({
    elonezet: `Az első óra időpontja: ${mikor(ora.kezdes)}`, felirat: 'A FOGLALÁS VÉGLEGES', cim: 'Találkozunk az első órán!',
    belso: p(`Kedves ${esc(c.nev)}!`)
      + p(`Megkaptam a ${ft(j.foglalo_osszeg || FOGLALO_FT)} foglalót, ${c.szulo ? `${esc(diakNev(j))} első órája` : 'az első órád'} végleges:`)
      + doboz(oraAdatok(ora.kezdes, ora.perc, j.helyszin, ora.meet_link || j.meet_link), '#1F6F64')
      + p(`<br>Díjmentes lemondás eddig: <b>${esc(mikor(hatar))}</b>. A foglalót az óra után 3 munkanapon belül visszautalom a kártyára.`)
      + p(`A csatolt naptárfájllal az óra egy kattintással felvehető a telefon naptárába.${Date.parse(ora.kezdes) - Date.now() > 50 * 3600e3 ? ' Két nappal az óra előtt emlékeztetőt is küldök.' : ''}`),
    labjegyzet: `Feltételek: <a href="${ASZF_URL}" style="color:#1F6F64">papaimatek.hu/aszf-orak.html</a> · Lemondás: válasz erre a levélre vagy +36 30 216 5768.`,
  });
  const naptar = ics({ uid: ora.id, kezdes: ora.kezdes, perc: ora.perc, cim: `Matekóra – Zámbó Zsombor (${diakNev(j)})`, hely: j.helyszin === 'online' ? (ora.meet_link || j.meet_link || 'Online, Google Meet') : 'Pápa', leiras: `Díjmentes lemondás: ${mikor(hatar)}-ig. papaimatek.hu` });
  await K.level({
    from: K.FELADO(), to: cimek, reply_to: K.CIMZETT(), subject: `Végleges: első matekóra ${mikor(ora.kezdes)}`, html,
    attachments: [{ filename: 'matekora.ics', content: Buffer.from(naptar).toString('base64'), content_type: 'text/calendar' }],
  });
}

// 3) foglaló visszautalva / megtartva
async function foglaloLevel(j, visszautalva, ok) {
  const c = cimzett(j);
  const html = T.sablon({
    elonezet: visszautalva ? 'Visszautaltam a foglalót.' : 'A foglalót megtartottam.', felirat: 'FOGLALÓ', cim: visszautalva ? 'Visszautaltam a foglalót' : 'A foglaló nem jár vissza',
    belso: p(`Kedves ${esc(c.nev)}!`)
      + (visszautalva
        ? p(`A ${ft(j.foglalo_osszeg || FOGLALO_FT)} foglalót visszautaltam arra a kártyára, amellyel fizetett. A bank általában 5–10 munkanapon belül jóváírja.`) + p('Köszönöm a bizalmat!')
        : p(`${ok === 'lemondta_keson' ? 'Az első órát 24 órán belül mondták le' : 'Az első órán a diák nem jelent meg'}, ezért a feltételek szerint a ${ft(j.foglalo_osszeg || FOGLALO_FT)} foglaló nem jár vissza.`) + p('Ha Ön szerint ez tévedés, kérem, válaszoljon erre a levélre.')),
  });
  await K.level({ from: K.FELADO(), to: [c.email], reply_to: K.CIMZETT(), subject: visszautalva ? 'Visszautaltam a foglalót – papaimatek.hu' : 'A foglaló nem jár vissza – papaimatek.hu', html });
}

// 4) emlékeztető (2 nappal az óra előtt)
async function emlekeztetoLevel(cimek, t, ora) {
  const hatar = hatarIdo(ora.kezdes);
  const hely = ora.meet_link ? 'online' : (t.helyszin === 'online' ? 'online' : 'szemelyes');
  const html = T.sablon({
    elonezet: `Díjmentes lemondás: ${mikor(hatar)}-ig.`, felirat: 'EMLÉKEZTETŐ', cim: 'Két nap múlva matekóra',
    belso: p('Szia!') + p(`Emlékeztető: ${esc(t.nev)} következő órája:`)
      + doboz(oraAdatok(ora.kezdes, ora.perc, hely, ora.meet_link), '#FFC21A')
      + p(`<br>Ha nem jó az időpont, <b>${esc(mikor(hatar))}</b>-ig díjmentesen lemondható – a Feladataim oldalon, válaszlevélben vagy telefonon (+36 30 216 5768). Később lemondott vagy elmulasztott óra díját ki kell fizetni.`),
    gombUrl: `${ALAP_URL}/feladataim.html#orak`, gombSzoveg: 'Óráim megnyitása',
  });
  await K.level({ from: K.FELADO(), to: cimek, reply_to: K.CIMZETT(), subject: `Emlékeztető: matekóra ${mikor(ora.kezdes)}`, html });
}

// 5) lemondás visszaigazolása a diáknak/szülőnek
async function lemondasLevel(cimek, t, ora, fizetos, kesoi) {
  const html = T.sablon({
    elonezet: fizetos ? `Az óra díja (${ft(ora.ar)}) fizetendő.` : 'Az óra lemondása díjmentes.', felirat: 'ÓRALEMONDÁS', cim: 'Az órát lemondtad',
    belso: p('Szia!') + p(`Rögzítettem, hogy ${esc(t.nev)} órája elmarad:`)
      + doboz(`<b>Óra:</b> ${esc(mikor(ora.kezdes))}`, '#1F6F64')
      + (fizetos
        ? doboz(`A lemondás 24 órán belül érkezett, ezért az óra díját (<b>${ft(ora.ar)}</b>) ki kell fizetni. A következő számlán szerepel.`, '#C8432F')
        : p(kesoi ? '<br>A lemondás 24 órán belül érkezett. Ezúttal nem számolok fel díjat, de a jövőben a 24 órán belül lemondott óra díját ki kell fizetni.' : '<br>A lemondás időben érkezett, díjat nem számolok fel.')),
  });
  await K.level({ from: K.FELADO(), to: cimek, reply_to: K.CIMZETT(), subject: `Óralemondás: ${mikor(ora.kezdes)}${fizetos ? ' (díjköteles)' : ''}`, html });
}

// a diák + szülő címei egy tanítványnál (ismétlés nélkül)
async function tanitvanyCimek(t) {
  const l = [await T.diakEmail(t).catch(() => null), t.szulo_email].filter(Boolean).map((x) => String(x).trim());
  return [...new Map(l.map((x) => [x.toLowerCase(), x])).values()];
}

/* ---------- jelentkezés → tanítvány + első óra ---------- */
async function szolgaltatasOsztalyra(osztaly) {
  const szolg = await K.supabase('szolgaltatasok?select=id,nev', { method: 'GET' }).catch(() => []);
  const szid = (re) => { const x = szolg.find((s) => re.test(s.nev)); return x ? x.id : null; };
  const o = Number(osztaly);
  return o === 8 ? szid(/^8\. osztályos/) : (o >= 5 && o <= 7 ? szid(/^5–7/) : (o >= 9 ? szid(/^Középiskolás/) : (o === 4 || o === 3 ? szid(/^4\. \/ 6\./) : null)));
}

async function tanitvanyEsOra(j) {
  let tanId = j.tanitvany_id;
  if (!tanId) {
    const szulo = j.ki === 'szulo';
    const sor = {
      nev: diakNev(j), evfolyam: j.osztaly ? `${j.osztaly}.` : null, helyszin: TAN_HELY[j.helyszin] || null, statusz: 'aktiv',
      szolgaltatas_id: await szolgaltatasOsztalyra(j.osztaly),
      diak_email: szulo ? null : j.email, diak_telefon: szulo ? null : j.telefon,
      szulo_nev: szulo ? j.nev : (j.szulo_nev || null), szulo_email: szulo ? j.email : (j.szulo_email || null), szulo_telefon: szulo ? j.telefon : null,
      szamla_nev: j.szamla_nev, szamla_irsz: j.szamla_irsz, szamla_varos: j.szamla_varos, szamla_cim: j.szamla_cim,
      meet_link: j.meet_link || null,
      megjegyzes: `Weboldali jelentkezés (#${j.id}), első óra ${ft(j.foglalo_osszeg || FOGLALO_FT)} foglalóval. ÁSZF elfogadva: ${mikor(j.megerositve_at || Date.now())}.`,
    };
    tanId = (await K.supabase('tanitvanyok', { method: 'POST', body: JSON.stringify(sor) }))[0].id;
  }
  let ora = j.ora_id ? (await K.supabase(`orak?id=eq.${j.ora_id}&select=*`, { method: 'GET' }))[0] : null;
  if (!ora) {
    ora = (await K.supabase('orak', { method: 'POST', body: JSON.stringify({
      tanitvany_id: tanId, kezdes: j.elso_ora_kezdes, perc: j.elso_ora_perc || 60, statusz: 'tervezett', ar: 0, fizetos: false,
      tema: 'Első óra (ingyenes)', meet_link: j.meet_link || null, jegyzet: `Foglaló: ${ft(j.foglalo_osszeg || FOGLALO_FT)} (jelentkezés #${j.id}). Az óra után az admin Jelentkezők fülén zárd le.`,
      updated_at: new Date().toISOString(),
    }) }))[0];
  }
  await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify({ tanitvany_id: tanId, ora_id: ora.id }) });
  await naptarSzinkron(ora.id).catch((e) => console.error('[foglalas] naptár', e.message));
  return { tanId, ora };
}

async function naptarSzinkron(oraId) {
  if (!G.beallitva()) return;
  const o = (await K.supabase(`orak?id=eq.${oraId}&select=*,tanitvanyok(id,nev,evfolyam,helyszin,meet_link,szulo_nev,szulo_telefon,szolgaltatasok(nev))`, { method: 'GET' }))[0];
  if (!o) return;
  const t = o.tanitvanyok;
  const r = await G.szinkronOra(o, t, t && t.szolgaltatasok && t.szolgaltatasok.nev);
  if (r && 'naptar_id' in r && r.naptar_id !== o.naptar_id) await K.supabase(`orak?id=eq.${o.id}`, { method: 'PATCH', body: JSON.stringify({ naptar_id: r.naptar_id }) });
}

/* ---------- a Stripe-webhook ága: a foglaló befizetve ---------- */
async function foglaloFizetve(sess) {
  const id = Number(sess.metadata && sess.metadata.jelentkezes_id);
  if (!id) return;
  const pi = typeof sess.payment_intent === 'string' ? sess.payment_intent : null;
  const sorok = await K.supabase(`jelentkezesek?id=eq.${id}&foglalo_statusz=is.null`, {
    method: 'PATCH',
    body: JSON.stringify({
      foglalo_statusz: 'fizetve', statusz: 'vegleges', foglalo_fizetve_at: new Date().toISOString(),
      stripe_session_id: sess.id, stripe_payment_intent: pi, foglalo_osszeg: Math.round((sess.amount_total || 0) / 100), token_hash: null,
    }),
  });
  let j = sorok && sorok[0];
  if (!j) {
    // már feldolgozva; ha ez egy MÁSIK, dupla befizetés, azonnal visszautaljuk
    const m = (await K.supabase(`jelentkezesek?id=eq.${id}&select=stripe_payment_intent`, { method: 'GET' }))[0];
    if (m && pi && m.stripe_payment_intent && m.stripe_payment_intent !== pi) {
      await K.stripe('refunds', { payment_intent: pi, 'metadata[ok]': 'dupla befizetes' }).catch((e) => console.error('[foglalas] dupla befizetés visszautalása', e.message));
    }
    return;
  }
  const { ora } = await tanitvanyEsOra(j);
  j = Object.assign({}, j, { ora_id: ora.id });
  const ki = [veglegesLevel(j, ora)];
  ki.push(K.level({
    from: K.FELADO(), to: [K.CIMZETT()], reply_to: cimzett(j).email,
    subject: `✅ Első óra végleges: ${diakNev(j)} – ${mikor(ora.kezdes)}`,
    html: K.keret('Megerősített első óra, foglaló befizetve', K.tabla([
      ['Diák', diakNev(j)], ['Osztály', `${j.osztaly}.`], ['Időpont', mikor(ora.kezdes)], ['Helyszín', HELY[j.helyszin] || j.helyszin],
      ['Megerősítette', `${cimzett(j).nev} <${cimzett(j).email}>`], ['Foglaló', ft(j.foglalo_osszeg)],
      ['Számlázás', `${j.szamla_nev}, ${j.szamla_irsz} ${j.szamla_varos}, ${j.szamla_cim}`],
    ]) + '<p style="margin-top:14px">A tanítványi adatlap és az óra elkészült. Az óra után az admin <b>Jelentkezők</b> fülén jelöld: megjelent → a foglaló automatikusan visszamegy.</p>'),
  }));
  (await Promise.allSettled(ki)).forEach((x) => { if (x.status === 'rejected') console.error('[foglalas] e-mail:', x.reason && x.reason.message); });
}

module.exports = {
  PROGRAM, FOGLALO_FT, LEMONDASI_HATAR_ORA, DIJ_TOL, MEGEROSITES_ORA, ASZF_URL, HELY,
  ujToken, tokenHash, dijKoteles, hatarIdo, mikor, cimzett, diakNev, keresztnev, ft,
  megerositoLevel, veglegesLevel, foglaloLevel, emlekeztetoLevel, lemondasLevel, tanitvanyCimek,
  tanitvanyEsOra, naptarSzinkron, foglaloFizetve,
};
