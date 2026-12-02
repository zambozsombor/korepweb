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
const HELY = { szemelyes: 'személyesen, Pápán', papa: 'személyesen, Pápán', ugod: 'személyesen, Ugodon', online: 'online, Google Meeten' };
const TAN_HELY = { szemelyes: 'papa', papa: 'papa', ugod: 'ugod', online: 'online' };

/* ---------- szabad időpontok ----------
   Heti rend: melyik napon mettől meddig és hol lehet óra (budapesti idő; 1 = hétfő … 7 = vasárnap).
   Ebből kiesnek: a meglévő órák, a függőben lévő foglalások és az adminban letiltott sávok, mindegyik ±15 perc szünettel. */
const HETI_REND = {
  1: { tol: '08:00', ig: '20:00', helyek: ['ugod', 'online'] },
  2: { tol: '08:00', ig: '20:00', helyek: ['online'] },
  3: { tol: '08:00', ig: '20:00', helyek: ['papa', 'online'] },
  4: { tol: '08:00', ig: '20:00', helyek: ['ugod', 'online'] },
  5: { tol: '08:00', ig: '20:00', helyek: ['papa', 'online'] },
  6: { tol: '08:00', ig: '12:00', helyek: ['papa', 'online'] },
};
const SZUNET_PERC = 15;        // két óra között
const ELORE_MIN_ORA = 24;      // legkorábban ennyivel előre foglalható
const ELORE_MAX_NAP = 21;      // legfeljebb ennyi nappal előre
const RACS_PERC = 30;          // a kínált kezdési időpontok rácsa (+ közvetlenül a foglalt sávok után)
const HELY_ROVID = { papa: 'Pápa', ugod: 'Ugod', online: 'Online' };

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
  const naptar = ics({ uid: ora.id, kezdes: ora.kezdes, perc: ora.perc, cim: `Matekóra – Zámbó Zsombor (${diakNev(j)})`, hely: j.helyszin === 'online' ? (ora.meet_link || j.meet_link || 'Online, Google Meet') : (HELY_ROVID[j.helyszin] || 'Pápa'), leiras: `Díjmentes lemondás: ${mikor(hatar)}-ig. papaimatek.hu` });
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
  const hely = ora.meet_link ? 'online' : (t.helyszin || 'papa');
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

// 6) a diák a felületén foglalt órát: visszaigazolás neki + a szülőnek, értesítés neked
async function foglalasLevel(t, ora, hely) {
  const hatar = hatarIdo(ora.kezdes);
  const cimek = await tanitvanyCimek(t);
  const html = T.sablon({
    elonezet: `Új óra: ${mikor(ora.kezdes)}`, felirat: 'ÓRAFOGLALÁS', cim: 'Lefoglaltad az órát',
    belso: p('Szia!') + p(`Rögzítettem ${esc(t.nev)} új óráját:`) + doboz(oraAdatok(ora.kezdes, ora.perc, hely, ora.meet_link), '#1F6F64')
      + p(`<br>Díjmentes lemondás eddig: <b>${esc(mikor(hatar))}</b>. Később lemondott vagy elmulasztott óra díját ki kell fizetni.`),
    gombUrl: `${ALAP_URL}/feladataim.html#orak`, gombSzoveg: 'Óráim megnyitása',
  });
  const ki = [];
  if (cimek.length) ki.push(K.level({ from: K.FELADO(), to: cimek, reply_to: K.CIMZETT(), subject: `Órafoglalás: ${mikor(ora.kezdes)}`, html }));
  ki.push(K.level({
    from: K.FELADO(), to: [K.CIMZETT()], subject: `Új óra (a diák foglalta): ${t.nev} – ${mikor(ora.kezdes)}`,
    html: K.keret('A diák órát foglalt', K.tabla([['Diák', t.nev], ['Időpont', `${mikor(ora.kezdes)} (${ora.perc} perc)`], ['Helyszín', HELY[hely] || hely], ['Díj', ft(ora.ar)]])
      + (hely === 'online' && !ora.meet_link ? '<p style="margin-top:12px"><b>Teendő:</b> online óra – adj meg hozzá Meet-linket az adminban.</p>' : '')),
  }));
  (await Promise.allSettled(ki)).forEach((x) => { if (x.status === 'rejected') console.error('[foglalas] e-mail:', x.reason && x.reason.message); });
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

// a budapesti idő eltolása (perc) az adott napon, délben
function bpEltolas(datum) {
  const [y, m, d] = datum.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d, 12);
  const h = Number(new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/Budapest', hour: '2-digit', hourCycle: 'h23' }));
  return (h - 12) * 60;
}
function bpIdo(datum, hhmm) {
  const [y, m, d] = datum.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return Date.UTC(y, m - 1, d, hh, mm) - bpEltolas(datum) * 60e3;
}
const bpDatum = (ms) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });
const bpNap = (datum) => { const [y, m, d] = datum.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7; };
const napLista = (tolMs, napok) => { const l = []; for (let i = 0; i <= napok; i++) { const d = bpDatum(tolMs + i * 864e5); if (!l.includes(d)) l.push(d); } return l; };

// foglalt sávok [kezdés, vége] ms-ban (szünet nélkül), az adott időszakban; kizar: ez a jelentkezés ne számítson
async function foglaltSavok(tolMs, igMs, kizarJelentkezes) {
  const tol = new Date(tolMs - 864e5).toISOString(), ig = new Date(igMs + 864e5).toISOString();
  const enc = encodeURIComponent;
  const [orak, tartas, tiltas] = await Promise.all([
    K.supabase(`orak?statusz=in.(tervezett,megtartott)&kezdes=gte.${enc(tol)}&kezdes=lt.${enc(ig)}&select=id,kezdes,perc`, { method: 'GET' }),
    K.supabase(`jelentkezesek?statusz=eq.megerositesre_var&foglalo_statusz=is.null&token_lejar=gt.${enc(new Date().toISOString())}&elso_ora_kezdes=not.is.null&select=id,elso_ora_kezdes,elso_ora_perc`, { method: 'GET' }),
    K.supabase('foglalasi_tiltasok?select=*', { method: 'GET' }).catch(() => []),
  ]);
  const savok = [];
  orak.forEach((o) => { const s0 = Date.parse(o.kezdes); savok.push({ s: s0, e: s0 + (o.perc || 60) * 60e3, ok: 'ora', id: o.id }); });
  tartas.filter((j) => j.id !== kizarJelentkezes).forEach((j) => { const s0 = Date.parse(j.elso_ora_kezdes); savok.push({ s: s0, e: s0 + (j.elso_ora_perc || 60) * 60e3, ok: 'tartas', id: j.id }); });
  const nyitasok = tiltas.filter((x) => x.tipus === 'nyitas').map((x) => [Date.parse(x.kezdes), Date.parse(x.vege)]);
  for (const x of tiltas.filter((y) => y.tipus === 'egyszeri')) savok.push({ s: Date.parse(x.kezdes), e: Date.parse(x.vege), ok: 'tiltas', id: x.id });
  const heti = tiltas.filter((y) => y.tipus === 'heti');
  for (const d of napLista(tolMs, Math.ceil((igMs - tolMs) / 864e5) + 1)) {
    for (const x of heti.filter((y) => y.nap === bpNap(d))) {
      const s0 = bpIdo(d, x.tol), e0 = bpIdo(d, x.ig);
      if (nyitasok.some(([a, b]) => a <= s0 && b >= e0)) continue; // erre a napra feloldva
      savok.push({ s: s0, e: e0, ok: 'heti', id: x.id });
    }
  }
  return savok;
}

// szabad kezdési időpontok helyszín és óra hossza szerint, napokra bontva
async function szabadIdopontok(hely, perc, opciok) {
  const o = opciok || {};
  const most = Date.now();
  const elso = most + ELORE_MIN_ORA * 3600e3, utolso = most + ELORE_MAX_NAP * 864e5;
  const savok = await foglaltSavok(most, utolso, o.kizar);
  const sz = SZUNET_PERC * 60e3, hossz = perc * 60e3;
  const napok = [];
  for (const d of napLista(most, ELORE_MAX_NAP + 1)) {
    const r = HETI_REND[bpNap(d)];
    if (!r || !r.helyek.includes(hely)) continue;
    const ny = bpIdo(d, r.tol), zar = bpIdo(d, r.ig);
    const napSavok = savok.filter((x) => x.e + sz > ny && x.s - sz < zar);
    const jelolt = new Set();
    for (let t = ny; t + hossz <= zar; t += RACS_PERC * 60e3) jelolt.add(t);
    napSavok.forEach((x) => { const t = x.e + sz; if (t >= ny && t + hossz <= zar) jelolt.add(t); });
    jelolt.add(zar - hossz); // a nap utolsó lehetséges kezdése (pl. szombat 11:15-kor egy 45 perces óra)
    const idok = [...jelolt].sort((a, b) => a - b)
      .filter((t) => t >= elso && t <= utolso && t + hossz <= zar && !napSavok.some((x) => t < x.e + sz && t + hossz > x.s - sz));
    if (idok.length) napok.push({ datum: d, nap: bpNap(d), idok: idok.map((t) => new Date(t).toISOString()) });
  }
  return napok;
}
async function szabadE(hely, perc, kezdes, opciok) {
  const t = Date.parse(kezdes); if (!t) return false;
  const napok = await szabadIdopontok(hely, perc, opciok);
  return napok.some((n) => n.idok.some((x) => Date.parse(x) === t));
}

// az óra hossza (perc) és díja az osztályhoz / tanítványhoz tartozó szolgáltatás szerint
async function percOsztalyra(osztaly) {
  const id = await szolgaltatasOsztalyra(osztaly);
  if (id) { const s0 = (await K.supabase(`szolgaltatasok?id=eq.${id}&select=perc`, { method: 'GET' }).catch(() => []))[0]; if (s0 && s0.perc) return s0.perc; }
  return Number(osztaly) === 8 ? 60 : 45;
}
async function tanitvanyAr(t) {
  let s0 = null;
  if (t.szolgaltatas_id) s0 = (await K.supabase(`szolgaltatasok?id=eq.${t.szolgaltatas_id}&select=ar,perc`, { method: 'GET' }).catch(() => []))[0] || null;
  const evf = parseInt(String(t.evfolyam || ''), 10);
  return { ar: t.egyedi_ar != null ? t.egyedi_ar : (s0 ? s0.ar : null), perc: (s0 && s0.perc) || (evf === 8 ? 60 : 45) };
}

// a foglaló Stripe-fizetőoldala (a megerősítő oldalról és – szülőnél/nagykorúnál – közvetlenül az űrlapról)
async function fizetoOldal(j, alap, token) {
  const c = cimzett(j);
  const lejar = Math.max(Math.floor(Date.now() / 1000) + 31 * 60, Math.min(Math.floor(Date.parse(j.token_lejar) / 1000), Math.floor(Date.now() / 1000) + 23 * 3600));
  const sess = await K.stripe('checkout/sessions', {
    mode: 'payment',
    locale: 'hu',
    customer_email: c.email,
    client_reference_id: `J${j.id}`,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'huf',
    'line_items[0][price_data][unit_amount]': String(FOGLALO_FT * 100), // a Stripe a HUF-ot két tizedessel kéri
    'line_items[0][price_data][product_data][name]': 'Foglaló – első matekóra (visszajár)',
    'line_items[0][price_data][product_data][description]': `${diakNev(j)} · ${mikor(j.elso_ora_kezdes)}. Ha a diák megjelenik, az óra után visszautalom.`,
    'metadata[program]': PROGRAM,
    'metadata[jelentkezes_id]': String(j.id),
    'payment_intent_data[description]': `Foglaló – első óra – ${diakNev(j)}`,
    'payment_intent_data[metadata][program]': PROGRAM,
    'payment_intent_data[metadata][jelentkezes_id]': String(j.id),
    expires_at: String(lejar),
    success_url: `${alap}/foglalas.html?fizetes=sikeres`,
    cancel_url: `${alap}/foglalas.html?megszakitva=1&t=${encodeURIComponent(token)}`,
  });
  await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify({ stripe_session_id: sess.id }) }).catch(() => {});
  return sess.url;
}

module.exports = {
  HETI_REND, SZUNET_PERC, ELORE_MIN_ORA, ELORE_MAX_NAP, HELY_ROVID, bpIdo, bpDatum, bpNap, foglaltSavok, szabadIdopontok, szabadE, percOsztalyra, tanitvanyAr, fizetoOldal,
  PROGRAM, FOGLALO_FT, LEMONDASI_HATAR_ORA, DIJ_TOL, MEGEROSITES_ORA, ASZF_URL, HELY,
  ujToken, tokenHash, dijKoteles, hatarIdo, mikor, cimzett, diakNev, keresztnev, ft,
  megerositoLevel, veglegesLevel, foglaloLevel, foglalasLevel, emlekeztetoLevel, lemondasLevel, tanitvanyCimek,
  tanitvanyEsOra, naptarSzinkron, foglaloFizetve,
};
