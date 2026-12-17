/* Közös segédek az egyéni órák foglalásához: szülői/saját e-mailes megerősítés, online előre fizetés (Stripe),
   24 órás lemondási szabály (az _ előtag miatt nem önálló végpont).
   2026. dec. 17-től minden weboldalon foglalt óra díját a megerősítéskor online, előre kell kifizetni
   (ORA_PROGRAM); a 24 óránál korábban lemondott óra díja automatikusan visszajár (oraVisszaterites).
   A foglalós részek (PROGRAM) a régi, már befizetett foglalók lezárásához maradtak meg. */
const crypto = require('crypto');
const K = require('./_8het-kozos.js');
const T = require('./_tanitvany-kozos.js');
const G = require('./_gcal.js');

const PROGRAM = 'foglalo-egyeni';          // a régi foglalós Stripe-munkamenetek metadata.program értéke
const ORA_PROGRAM = 'ora-elore-fizetes';    // az előre fizetett órák Stripe-munkameneteinek metadata.program értéke
const FOGLALO_FT = 2000;                    // a régi foglaló összege (csak a még lezáratlan régi foglalókhoz)
const LEMONDASI_HATAR_ORA = 24;             // ennyi órával előtte még díjmentes a lemondás
// a 24 órán belüli lemondás ettől az időponttól díjköteles (a meglévő tanítványok 15 napos előzetes értesítése miatt)
const DIJ_TOL = '2026-12-17T00:00:00+01:00';
// 2026. december 17-től az első óra is fizetős; az ez előtt leadott jelentkezéseknél díjmentes marad
const INGYENES_ELSO_ORA_VEGE = '2026-12-17T00:00:00+01:00';
// (az előre fizetés bevezetése óta minden új jelentkezésnél rögzítjük az óradíjat: ora_dij → mindig fizetős)
const elsoIngyenes = (j) => !!j && !j.visszatero && !(j.ora_dij > 0) && !!j.aszf_elfogadva_at && Date.parse(j.aszf_elfogadva_at) < Date.parse(INGYENES_ELSO_ORA_VEGE);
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
const SZIN = { '#FFC21A': '#E0A63A', '#C9A227': '#E0A63A', '#1F6F64': '#1F7A6E' };
const doboz = (html, szin) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 4px"><tr><td style="background:#F3F7F5;border-left:4px solid ${SZIN[szin] || szin || '#1F7A6E'};border-radius:0 12px 12px 0;padding:14px 18px;font-family:'Hanken Grotesk',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.55;color:#14211F">${html}</td></tr></table>`;

function oraAdatok(kezdes, perc, helyszin, link) {
  return `<b>Időpont:</b> ${esc(mikor(kezdes))} (${perc || 60} perc)<br><b>Helyszín:</b> ${esc(HELY[helyszin] || helyszin || '–')}${link ? `<br><b>Óralink:</b> <a href="${esc(link)}">${esc(link)}</a>` : ''}`;
}

// online óra: hogyan kapja meg a diák a Google Meet-linket – a diák által megadott e-mail-címre, kézzel küldöm
const FELVETEL_FT = 500;                    // online óra felvétele (kérésre)
const diakEmailJ = (j) => j.diak_email || (j.ki === 'diak' ? j.email : '') || '';
const linkSzabaly = (cim) => `<b>Online óra – így érkezik a link:</b> a Google Meet-meghívót (az óra linkjét) ${cim ? `a(z) <b>${esc(cim)}</b> címre` : 'a diák megadott e-mail-címére'} küldöm, <b>legkésőbb az óra előtti napon</b>. Az óra kezdésekor csak a linkre kell kattintani – telefonon a Google Meet alkalmazással, számítógépen böngészőből. Ha az óra előtti nap estéjéig nem érkezik meg, érdemes a Spam / Promóciók mappát is megnézni, vagy jelezni a +36 30 216 5768-as számon.`;
const felvetelSzoveg = (j) => (j.felvetel ? `<br><b>Órafelvétel:</b> kérve (+${FELVETEL_FT} Ft) – az óra után a videó linkjét a(z) ${esc(diakEmailJ(j) || cimzett(j).email)} címre küldöm.` : '');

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
// 1) megerősítés (a szülőnek, nagykorú diáknál a diáknak) – foglaló nélkül
async function megerositoLevel(j, token) {
  const c = cimzett(j);
  const link = `${ALAP_URL}/foglalas.html#t=${token}`;
  const vissza = !!j.visszatero;
  const kinek = c.szulo ? `${diakNev(j)} ${vissza ? 'következő' : 'első'} matekórájának` : `a${vissza ? ' következő' : 'z első'} matekórája`;
  const html = T.sablon({
    elonezet: `Kérem, erősítse meg ${kinek} időpontját ${mikor(j.token_lejar)}-ig.`,
    felirat: vissza ? 'ÓRAFOGLALÁS – MEGERŐSÍTÉS' : 'ELSŐ ÓRA – MEGERŐSÍTÉS', cim: 'Kérem, erősítse meg a foglalást',
    belso: p(`Kedves ${esc(c.nev)}!`)
      + p(c.szulo ? `${esc(diakNev(j))} ${vissza ? 'új órát foglalt' : 'jelentkezett hozzám matekórára'}. Az óra időpontját lefoglaltam:` : `Lefoglaltam a${vissza ? 'z órád' : 'z első órád'} időpontját:`)
      + doboz(oraAdatok(j.elso_ora_kezdes, j.elso_ora_perc, j.helyszin, j.meet_link), '#FFC21A')
      + p(elsoIngyenes(j)
        ? '<br><b>Az első óra ingyenes</b> és kötelezettségmentes. A foglalás akkor válik véglegessé, ha a lenti gombbal megerősíti, és elfogadja a feltételeket.'
        : `<br>Az óra díja <b>${j.ora_dij ? ft(j.ora_dij) : 'a szokásos óradíj'}</b>${j.felvetel ? ` (benne ${ft(FELVETEL_FT)} az óra felvételéért)` : ''}, amelyet a foglaláskor <b>online, bankkártyával</b> kell kifizetni. A foglalás akkor válik véglegessé, ha a lenti gombbal megerősíti, megadja a számlázási adatokat, és kifizeti az óra díját.`)
      + doboz(`<b>Lemondási szabály:</b> minden óra legkésőbb <b>24 órával a kezdése előtt</b> mondható le díjmentesen${elsoIngyenes(j) ? '' : ' – ilyenkor a kifizetett díjat automatikusan visszautalom a kártyára'}. Később lemondott vagy elmulasztott óra díja nem jár vissza.`, '#C8432F')
      + p(`<br>A link <b>${esc(mikor(j.token_lejar))}</b>-ig érvényes; ha addig nincs megerősítés, az időpontot felszabadítom.`),
    gombUrl: link, gombSzoveg: elsoIngyenes(j) ? 'A foglalás megerősítése' : 'Megerősítés és fizetés',
    labjegyzet: `A feltételek: <a href="${ASZF_URL}" style="color:#9FD8CC">papaimatek.hu/aszf-orak.html</a> · Ha nem Ön kérte a foglalást, hagyja figyelmen kívül ezt a levelet. Kérdés esetén válaszoljon erre a levélre, vagy hívjon: +36 30 216 5768.`,
  });
  await K.level({ from: K.FELADO(), to: [c.email], reply_to: K.CIMZETT(), subject: `Kérem, erősítse meg: ${vissza ? 'matekóra' : 'első matekóra'} ${mikor(j.elso_ora_kezdes)}`, html });
  return c.email;
}

// 2) a foglalás végleges (a szülőnek/nagykorú diáknak, + a diáknak, ha más a címe)
async function veglegesLevel(j, ora) {
  const c = cimzett(j);
  const cimek = [c.email];
  if (j.ki === 'diak' && j.email && j.email.toLowerCase() !== String(c.email).toLowerCase()) cimek.push(j.email);
  const hatar = hatarIdo(ora.kezdes);
  const html = T.sablon({
    elonezet: `Az óra időpontja: ${mikor(ora.kezdes)}`, felirat: 'A FOGLALÁS VÉGLEGES', cim: j.visszatero ? 'Találkozunk az órán!' : 'Találkozunk az első órán!',
    belso: p(`Kedves ${esc(c.nev)}!`)
      + p(j.foglalo_osszeg ? `Megkaptam a ${ft(j.foglalo_osszeg)} foglalót, ${c.szulo ? `${esc(diakNev(j))} első órája` : 'az első órád'} végleges:`
        : `${j.fizetve_osszeg ? `Megkaptam az óra díját (${ft(j.fizetve_osszeg)}), köszönöm` : 'Köszönöm a megerősítést'}, ${c.szulo ? `${esc(diakNev(j))} ${j.visszatero ? 'órája' : 'első órája'}` : (j.visszatero ? 'az órád' : 'az első órád')} végleges:`)
      + doboz(oraAdatok(ora.kezdes, ora.perc, j.helyszin, ora.meet_link || j.meet_link), '#1F6F64')
      + p(`<br>Díjmentes lemondás eddig: <b>${esc(mikor(hatar))}</b>.${j.foglalo_osszeg ? ' A foglalót az óra után 3 munkanapon belül visszautalom a kártyára.' : ''}${j.fizetve_osszeg ? ' Ha eddig lemondja, a díjat automatikusan visszautalom a kártyára; később lemondott vagy elmulasztott óra díja nem jár vissza. A számlát e-mailben küldöm.' : ''}`)
      + (j.helyszin === 'online' && !(ora.meet_link || j.meet_link) ? doboz(linkSzabaly(diakEmailJ(j)) + felvetelSzoveg(j), '#FFC21A') : '')
      + p(`A csatolt naptárfájllal az óra egy kattintással felvehető a telefon naptárába.`),
    labjegyzet: `Feltételek: <a href="${ASZF_URL}" style="color:#9FD8CC">papaimatek.hu/aszf-orak.html</a> · Lemondás: válasz erre a levélre vagy +36 30 216 5768.`,
  });
  const naptar = ics({ uid: ora.id, kezdes: ora.kezdes, perc: ora.perc, cim: `Matekóra – Zámbó Zsombor (${diakNev(j)})`, hely: j.helyszin === 'online' ? (ora.meet_link || j.meet_link || 'Online, Google Meet') : (HELY_ROVID[j.helyszin] || 'Pápa'), leiras: `Díjmentes lemondás: ${mikor(hatar)}-ig. papaimatek.hu` });
  await K.level({
    from: K.FELADO(), to: cimek, reply_to: K.CIMZETT(), subject: `Végleges: ${j.visszatero ? 'matekóra' : 'első matekóra'} ${mikor(ora.kezdes)}`, html,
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
// vissza: null | { osszeg } (sikeres automatikus visszatérítés) | { hiba: true } (a visszatérítést kézzel kell indítani)
async function lemondasLevel(cimek, t, ora, fizetos, kesoi, vissza) {
  const elore = !!ora.stripe_payment_intent;
  const visszaSzoveg = !vissza ? '' : (vissza.hiba
    ? ' Az előre kifizetett díjat visszautalom a kártyára – erről külön értesítést kapsz.'
    : ` Az előre kifizetett díjat (<b>${ft(vissza.osszeg || ora.ar)}</b>) visszautaltam arra a kártyára, amellyel fizettél; a bank általában 5–10 munkanapon belül jóváírja.`);
  const html = T.sablon({
    elonezet: fizetos ? (elore ? 'Az előre kifizetett díj nem jár vissza.' : `Az óra díja (${ft(ora.ar)}) fizetendő.`) : (vissza ? 'Az óra díját visszautaltam.' : 'Az óra lemondása díjmentes.'), felirat: 'ÓRALEMONDÁS', cim: 'Az órát lemondtad',
    belso: p('Szia!') + p(`Rögzítettem, hogy ${esc(t.nev)} órája elmarad:`)
      + doboz(`<b>Óra:</b> ${esc(mikor(ora.kezdes))}`, '#1F6F64')
      + (fizetos
        ? doboz(elore
          ? `A lemondás 24 órán belül érkezett, ezért a feltételek szerint az előre kifizetett díj (<b>${ft(ora.ar)}</b>) nem jár vissza.`
          : `A lemondás 24 órán belül érkezett, ezért az óra díját (<b>${ft(ora.ar)}</b>) ki kell fizetni. A következő számlán szerepel.`, '#C8432F')
        : p((kesoi ? '<br>A lemondás 24 órán belül érkezett. Ezúttal nem számolok fel díjat, de a jövőben a 24 órán belül lemondott óra díja nem jár vissza.' : '<br>A lemondás időben érkezett, díjat nem számolok fel.') + visszaSzoveg)),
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
      diak_email: szulo ? (j.diak_email || null) : j.email, diak_telefon: szulo ? null : j.telefon,
      szulo_nev: szulo ? j.nev : (j.szulo_nev || null), szulo_email: szulo ? j.email : (j.szulo_email || null), szulo_telefon: szulo ? j.telefon : null,
      szamla_nev: j.szamla_nev, szamla_irsz: j.szamla_irsz, szamla_varos: j.szamla_varos, szamla_cim: j.szamla_cim,
      meet_link: j.meet_link || null,
      megjegyzes: j.visszatero
        ? `Visszatérőként foglalt a weboldalon (#${j.id}), de e-mail alapján nem találtam meglévő adatlapot – ellenőrizd, és ha kell, vond össze a régivel. ÁSZF elfogadva: ${mikor(j.megerositve_at || Date.now())}.`
        : `Weboldali jelentkezés (#${j.id}), ${elsoIngyenes(j) ? 'ingyenes' : 'fizetős'} első óra${j.foglalo_osszeg ? ` ${ft(j.foglalo_osszeg)} foglalóval` : ''}. ÁSZF elfogadva: ${mikor(j.megerositve_at || Date.now())}.`,
    };
    tanId = (await K.supabase('tanitvanyok', { method: 'POST', body: JSON.stringify(sor) }))[0].id;
  }
  let ora = j.ora_id ? (await K.supabase(`orak?id=eq.${j.ora_id}&select=*`, { method: 'GET' }))[0] : null;
  if (!ora) {
    let ar = 0, fizetos = false;
    if (!elsoIngyenes(j)) {
      const t = (await K.supabase(`tanitvanyok?id=eq.${tanId}&select=*`, { method: 'GET' }))[0];
      ar = (t && (await tanitvanyAr(t)).ar) || 0; fizetos = true;
    }
    ora = (await K.supabase('orak', { method: 'POST', body: JSON.stringify({
      tanitvany_id: tanId, kezdes: j.elso_ora_kezdes, perc: j.elso_ora_perc || 60, statusz: 'tervezett', ar, fizetos,
      tema: j.visszatero ? (j.felvetel ? 'Óra + felvétel' : null) : `${elsoIngyenes(j) ? 'Első óra (ingyenes)' : 'Első óra'}${j.felvetel ? ' + felvétel' : ''}`, meet_link: j.meet_link || null,
      jegyzet: (j.felvetel ? `FELVÉTELT KÉRT (+${FELVETEL_FT} Ft): az óra után a videó linkjét küldd el ide: ${diakEmailJ(j) || cimzett(j).email}. ` : '') + (j.helyszin === 'online' ? `Meet-meghívó ide: ${diakEmailJ(j) || cimzett(j).email}. ` : '') + (j.foglalo_osszeg ? `Foglaló: ${ft(j.foglalo_osszeg)} (jelentkezés #${j.id}). Az óra után az admin Jelentkezők fülén zárd le.` : `Weboldali foglalás (jelentkezés #${j.id}), e-mailben megerősítve.`),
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

/* ---------- a megerősítő link elfogadása: a foglalás végleges (foglaló nélkül) ---------- */
// extra: a jelentkezésbe a véglegesítéssel együtt írandó mezők (online fizetésnél a fizetés adatai);
// allapotok: mely állapotból véglegesíthető (fizetés után a „lejart” is, ha az időpont még szabad)
async function veglegesit(j0, extra, allapotok) {
  const all = (allapotok || ['megerositesre_var']).join(',');
  const sorok = await K.supabase(`jelentkezesek?id=eq.${j0.id}&statusz=in.(${all})&foglalo_statusz=is.null`, {
    method: 'PATCH', body: JSON.stringify(Object.assign({ statusz: 'vegleges' }, extra || {})), // a link megmarad: újra megnyitva „már végleges”
  });
  let j = sorok && sorok[0];
  if (!j) return false; // közben már véglegesítették
  const { tanId, ora } = await tanitvanyEsOra(j);
  j = Object.assign({}, j, { ora_id: ora.id });
  if (j.stripe_payment_intent && j.fizetes_statusz === 'fizetve') await fizetesRogzites(j, tanId, ora).catch((e) => console.error('[foglalas] fizetés rögzítése', e.message));
  const c = cimzett(j);
  const ki = [veglegesLevel(j, ora)];
  ki.push(K.level({
    from: K.FELADO(), to: [K.CIMZETT()], reply_to: c.email,
    subject: `✅ ${j.visszatero ? 'Óra' : 'Első óra'} megerősítve: ${diakNev(j)} – ${mikor(ora.kezdes)}`,
    html: K.keret(j.visszatero ? 'Visszatérő diák órája megerősítve' : 'Első óra megerősítve', K.tabla([
      ['Diák', diakNev(j)], ['Osztály', `${j.osztaly}.`], ['Időpont', `${mikor(ora.kezdes)} (${ora.perc} perc)`], ['Helyszín', HELY[j.helyszin] || j.helyszin],
      ['Megerősítette', `${c.nev} <${c.email}>`], ['Díj', elsoIngyenes(j) ? 'ingyenes első óra' : (j.fizetve_osszeg ? `${ft(j.fizetve_osszeg)} – online kifizetve (Stripe)` : ft(ora.ar))],
      ...(j.helyszin === 'online' ? [['Meet-meghívó ide', diakEmailJ(j) || `${cimzett(j).email} (a diák nem adott meg címet)`]] : []),
      ...(j.felvetel ? [['Órafelvétel', `KÉRT (+${FELVETEL_FT} Ft) – az óra után küldd el a videó linkjét`]] : []),
      ...(j.szamla_nev ? [['Számlázás', `${j.szamla_nev}, ${j.szamla_irsz} ${j.szamla_varos}, ${j.szamla_cim}${j.cim_ellenorizve === false ? ' ⚠️ az utca létezését nem sikerült automatikusan ellenőrizni' : ''}`]] : []),
    ]) + `<p style="margin-top:14px">${j.fizetve_osszeg ? '<b>Teendő:</b> állítsd ki a számlát a fenti adatokra (a befizetés a tanítvány adatlapján „kártya” módon rögzítve). ' : ''}${j.visszatero && !j0.tanitvany_id ? '<b>Teendő:</b> e-mail alapján nem találtam meglévő adatlapot, ezért újat hoztam létre – ellenőrizd a Tanítványok között. ' : ''}Az óra és a naptárbejegyzés elkészült.${j.helyszin === 'online' && !ora.meet_link ? ` <b>Online óra:</b> küldd el a Meet-meghívót a(z) ${esc(diakEmailJ(j) || c.email)} címre – a levélben azt ígértük: legkésőbb az óra előtti napon.` : ''}</p>`),
  }));
  (await Promise.allSettled(ki)).forEach((x) => { if (x.status === 'rejected') console.error('[foglalas] e-mail:', x.reason && x.reason.message); });
  return true;
}

// visszatérő diák: a meglévő tanítványi adatlap e-mail-cím alapján (diák vagy szülő címe); több találatnál a név dönt
async function tanitvanyKeres(emailek, nev) {
  const l = [...new Set(emailek.filter(Boolean).map((x) => String(x).trim().toLowerCase()))].filter((x) => /^[^\s@,()"]+@[^\s@,()"]+$/.test(x));
  if (!l.length) return null;
  const felt = l.flatMap((e) => [`diak_email.ilike."${e}"`, `szulo_email.ilike."${e}"`]).join(',');
  const talalat = (await K.supabase(`tanitvanyok?or=(${encodeURIComponent(felt)})&select=*`, { method: 'GET' }).catch(() => []))
    .filter((t) => l.includes(String(t.diak_email || '').toLowerCase()) || l.includes(String(t.szulo_email || '').toLowerCase()));
  if (talalat.length <= 1) return talalat[0] || null;
  const n = String(nev || '').trim().toLowerCase();
  const nevre = talalat.filter((t) => String(t.nev || '').trim().toLowerCase() === n);
  if (nevre.length === 1) return nevre[0];
  const aktiv = talalat.filter((t) => t.statusz !== 'befejezett');
  return aktiv.length === 1 ? aktiv[0] : null;
}

// visszatérő diák azonosítása az űrlapon: e-mail-cím VAGY telefonszám (a diáké vagy a szülőé) alapján, csak meglévő adatlapra
const telNorm = (x) => { let d = String(x || '').replace(/\D/g, ''); if (d.startsWith('0036')) d = d.slice(4); else if (d.startsWith('36') || d.startsWith('06')) d = d.slice(2); return d.length >= 8 ? d : ''; };
const nevNorm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
async function tanitvanyAzonositora(azonosito, nev) {
  const a = String(azonosito || '').trim();
  const email = /^[^\s@,()"]+@[^\s@,()"]+\.[^\s@,()"]{2,}$/.test(a) ? a.toLowerCase() : '';
  const tel = email ? '' : telNorm(a);
  if (!email && !tel) return { ervenytelen: true };
  const osszes = await K.supabase('tanitvanyok?select=*', { method: 'GET' });
  const t = (osszes || []).filter((x) => (email
    ? [x.diak_email, x.szulo_email].some((e) => String(e || '').trim().toLowerCase() === email)
    : [x.diak_telefon, x.szulo_telefon].some((f) => { const n = telNorm(f); return n && n === tel; })));
  if (!t.length) return { talalt: false };
  if (t.length === 1) return { talalt: true, tan: t[0] };
  const n = nevNorm(nev);
  const m = n ? t.filter((x) => nevNorm(x.nev) === n) : [];
  return m.length === 1 ? { talalt: true, tan: m[0] } : { talalt: true, tobb: true };
}
// kinek megy a megerősítés: ha van nyilvántartott szülői e-mail, a szülőnek; szülői cím nélkül csak nagykorú (12. évfolyam fölötti
// vagy nem iskolás) diák erősíthet meg a saját címéről; egyébként a foglalás nem indítható el az űrlapról
function visszateroCimzett(t) {
  const o = parseInt(t.evfolyam, 10);
  const iskolas = Number.isFinite(o) && o <= 12;
  if (t.szulo_email) return { ki: 'szulo', nev: t.szulo_nev || 'Szülő', email: t.szulo_email, telefon: t.szulo_telefon || '' };
  if (!iskolas && t.diak_email) return { ki: 'diak', nev: t.nev, email: t.diak_email, telefon: t.diak_telefon || '' };
  return null;
}
const tanitvanyOsztaly = (t) => { const o = parseInt(t.evfolyam, 10); return Number.isFinite(o) && o >= 4 && o <= 12 ? o : 12; };
const takar = (e) => String(e || '').replace(/^(.{2})[^@]*(@.*)$/, '$1…$2');

/* ---------- online előre fizetés (Stripe Checkout) ---------- */
// a jelentkezéshez tartozó óradíj: a jelentkezéskor rögzített összeg, különben a tanítvány / az osztály szerinti árlista
async function jelentkezesDij(j) {
  if (j.ora_dij > 0) return j.ora_dij;
  let ar = null;
  if (j.tanitvany_id) {
    const t = (await K.supabase(`tanitvanyok?id=eq.${j.tanitvany_id}&select=*`, { method: 'GET' }))[0];
    if (t) ar = (await tanitvanyAr(t)).ar;
  }
  if (ar == null && j.osztaly) {
    const id = await szolgaltatasOsztalyra(j.osztaly);
    if (id) { const s0 = (await K.supabase(`szolgaltatasok?id=eq.${id}&select=ar`, { method: 'GET' }).catch(() => []))[0]; ar = s0 ? s0.ar : null; }
  }
  return ar > 0 ? Math.round(ar) : null;
}

// Stripe Checkout munkamenet az óra díjára; a munkamenet legfeljebb a megerősítő link lejártáig él (min. 30 perc, a Stripe szabálya)
async function fizetesInditas(j, dij, opc) {
  const o = opc || {};
  const c = cimzett(j);
  const most = Date.now();
  const lejarMs = Math.min(Math.max(Date.parse(j.token_lejar) || 0, most + 31 * 60e3), most + 23.5 * 3600e3);
  if (j.stripe_session_id && j.fizetes_statusz === 'folyamatban') {
    // az előző, félbehagyott munkamenet lezárása (különben két fizetés is sikerülhetne – a második úgyis visszajárna)
    await K.stripe(`checkout/sessions/${encodeURIComponent(j.stripe_session_id)}/expire`, {}).catch(() => {});
  }
  const leiras = `${mikor(j.elso_ora_kezdes)}, ${j.elso_ora_perc || 60} perc, ${HELY[j.helyszin] || j.helyszin}`;
  const sess = await K.stripe('checkout/sessions', {
    mode: 'payment',
    locale: 'hu',
    customer_email: c.email,
    client_reference_id: `ora-${j.id}`,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'huf',
    'line_items[0][price_data][unit_amount]': String((j.felvetel ? dij - FELVETEL_FT : dij) * 100), // a Stripe a HUF-ot két tizedessel kéri
    'line_items[0][price_data][product_data][name]': `Matekóra – ${diakNev(j)}`.slice(0, 200),
    'line_items[0][price_data][product_data][description]': `Egyéni matekóra (Zámbó Zsombor): ${leiras}. 24 órával a kezdés előtt díjmentesen lemondható, a díj ilyenkor visszajár.`.slice(0, 500),
    ...(j.felvetel ? {
      'line_items[1][quantity]': '1',
      'line_items[1][price_data][currency]': 'huf',
      'line_items[1][price_data][unit_amount]': String(FELVETEL_FT * 100),
      'line_items[1][price_data][product_data][name]': 'Az óra felvétele (videó)',
      'line_items[1][price_data][product_data][description]': 'Az óra után a felvétel linkjét e-mailben küldöm.',
    } : {}),
    'metadata[program]': ORA_PROGRAM,
    'metadata[jelentkezes_id]': String(j.id),
    'metadata[felvetel]': j.felvetel ? 'igen' : 'nem',
    'metadata[szamla_nev]': String(j.szamla_nev || '').slice(0, 450),
    'metadata[szamla_cim]': `${j.szamla_irsz || ''} ${j.szamla_varos || ''}, ${j.szamla_cim || ''}`.slice(0, 450),
    'payment_intent_data[description]': `Matekóra – ${diakNev(j)} – ${leiras}`.slice(0, 900),
    'payment_intent_data[metadata][program]': ORA_PROGRAM,
    'payment_intent_data[metadata][jelentkezes_id]': String(j.id),
    expires_at: String(Math.floor(lejarMs / 1000)),
    success_url: `${ALAP_URL}/foglalas.html?fizetes=sikeres`,
    cancel_url: o.cancel_url || `${ALAP_URL}/foglalas.html?fizetes=megszakitva`,
  });
  // az időpont a fizetés idejére is foglalt marad (a link lejárta legalább a munkamenet lejártáig kitolódik)
  const tokenLejar = new Date(Math.max(Date.parse(j.token_lejar) || 0, lejarMs)).toISOString();
  await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify({ stripe_session_id: sess.id, fizetes_statusz: 'folyamatban', ora_dij: dij, token_lejar: tokenLejar }) });
  return sess.url;
}

// sikeres fizetés után: a befizetés a tanítvány egyenlegébe, a fizetés azonosítója az órához, a számlázási adatok az adatlapra
async function fizetesRogzites(j, tanId, ora) {
  await K.supabase(`orak?id=eq.${ora.id}`, { method: 'PATCH', body: JSON.stringify({ stripe_payment_intent: j.stripe_payment_intent, ar: j.fizetve_osszeg, fizetos: true }) });
  const mar = await K.supabase(`befizetesek?stripe_payment_intent=eq.${encodeURIComponent(j.stripe_payment_intent)}&select=id`, { method: 'GET' }).catch(() => []);
  if (!mar.length) {
    await K.supabase('befizetesek', { method: 'POST', body: JSON.stringify({
      tanitvany_id: tanId, datum: bpDatum(Date.now()), osszeg: j.fizetve_osszeg, mod: 'kartya', szamlazva: false,
      stripe_payment_intent: j.stripe_payment_intent, ora_id: ora.id,
      megjegyzes: `Online előre fizetve (Stripe) – óra: ${mikor(ora.kezdes)} (jelentkezés #${j.id})`,
    }) });
  }
  if (j.szamla_nev && j.tanitvany_id) {
    // visszatérő diák: a most megadott (ellenőrzött) számlázási adatok az adatlapra
    await K.supabase(`tanitvanyok?id=eq.${tanId}`, { method: 'PATCH', body: JSON.stringify({ szamla_nev: j.szamla_nev, szamla_irsz: j.szamla_irsz, szamla_varos: j.szamla_varos, szamla_cim: j.szamla_cim }) }).catch(() => {});
  }
}

// visszautalás a fizetőnek (pl. a foglalás közben lejárt és az időpontot más vette el, vagy dupla fizetés)
async function fizetesVisszautal(pi, j, ok, szoveg) {
  if (!pi) return;
  try { await K.stripe('refunds', { payment_intent: pi, 'metadata[jelentkezes_id]': String((j && j.id) || ''), 'metadata[ok]': ok }); } catch (e) {
    if (!/already been refunded|charge_already_refunded/i.test(e.message)) throw e;
  }
  const ki = [K.level({ from: K.FELADO(), to: [K.CIMZETT()], subject: `↩️ Automatikus visszautalás: ${j ? diakNev(j) : pi} – ${ok}`,
    html: K.keret('Automatikus visszautalás (Stripe)', K.tabla([['Ok', ok], ['Fizetés', pi], ...(j ? [['Jelentkezés', `#${j.id} – ${diakNev(j)}`], ['Időpont', j.elso_ora_kezdes ? mikor(j.elso_ora_kezdes) : '–']] : [])])) })];
  if (j && szoveg) {
    const c = cimzett(j);
    ki.push(K.level({ from: K.FELADO(), to: [c.email], reply_to: K.CIMZETT(), subject: 'Visszautaltam az óra díját – papaimatek.hu',
      html: T.sablon({ elonezet: 'Visszautaltam a befizetett összeget.', felirat: 'VISSZAUTALÁS', cim: 'Visszautaltam a befizetést',
        belso: p(`Kedves ${esc(c.nev)}!`) + p(szoveg) + p('A bank általában 5–10 munkanapon belül jóváírja. Új időpontot a <a href="https://www.papaimatek.hu/jelentkezes.html">papaimatek.hu/jelentkezes.html</a> oldalon foglalhat.') }) }));
  }
  (await Promise.allSettled(ki)).forEach((x) => { if (x.status === 'rejected') console.error('[foglalas] e-mail:', x.reason && x.reason.message); });
}

// a Stripe-webhook ága: az óra díja befizetve → a foglalás végleges (ha az időpont még érvényes), különben visszautalás
async function oraFizetve(sess) {
  const id = Number(sess.metadata && sess.metadata.jelentkezes_id);
  if (!id) return;
  const pi = typeof sess.payment_intent === 'string' ? sess.payment_intent : (sess.payment_intent && sess.payment_intent.id) || null;
  const osszeg = Math.round((sess.amount_total || 0) / 100);
  const j = (await K.supabase(`jelentkezesek?id=eq.${id}&select=*`, { method: 'GET' }))[0];
  if (!j) return fizetesVisszautal(pi, null, 'nincs ilyen jelentkezés');
  if (j.fizetes_statusz === 'fizetve') {
    if (j.stripe_payment_intent && j.stripe_payment_intent !== pi) return fizetesVisszautal(pi, j, 'dupla fizetés', 'Ugyanarra az órára kétszer érkezett befizetés, a másodikat visszautaltam. A foglalás érvényes.');
    return; // ugyanannak az eseménynek az ismétlése
  }
  // érvényes-e még a foglalás: nyitott vagy épp lejárt, jövőbeli, és az időpontot közben senki más nem vette el
  const t0 = Date.parse(j.elso_ora_kezdes), t1 = t0 + (j.elso_ora_perc || 60) * 60e3, sz = SZUNET_PERC * 60e3;
  let ok = null;
  if (!['megerositesre_var', 'lejart'].includes(j.statusz) || j.foglalo_statusz) ok = 'a foglalás már lezárult';
  else if (!(t0 > Date.now())) ok = 'az óra időpontja már elmúlt';
  else if ((await foglaltSavok(t0, t1, j.id)).some((x) => t0 < x.e + sz && t1 > x.s - sz)) ok = 'az időpontot közben más foglalta le';
  if (ok) {
    await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify({ fizetes_statusz: 'visszautalva', stripe_payment_intent: pi }) }).catch(() => {});
    return fizetesVisszautal(pi, j, ok, `A(z) ${mikor(j.elso_ora_kezdes)} időpontra szóló foglalás a fizetés beérkezésekor már nem volt érvényes (${ok}), ezért a befizetett ${ft(osszeg)} összeget visszautaltam arra a kártyára, amellyel fizetett.`);
  }
  const kesz = await veglegesit(j, { fizetes_statusz: 'fizetve', fizetve_osszeg: osszeg, fizetve_at: new Date().toISOString(), stripe_session_id: sess.id, stripe_payment_intent: pi }, ['megerositesre_var', 'lejart']);
  if (!kesz) {
    // közben (párhuzamosan) már véglegesítették: ha másik fizetéssel, ezt visszautaljuk
    const m = (await K.supabase(`jelentkezesek?id=eq.${id}&select=stripe_payment_intent`, { method: 'GET' }))[0];
    if (m && m.stripe_payment_intent && m.stripe_payment_intent !== pi) await fizetesVisszautal(pi, j, 'dupla fizetés', 'Ugyanarra az órára kétszer érkezett befizetés, a másodikat visszautaltam. A foglalás érvényes.');
  }
}

// lemondáskor (24 óránál korábban, vagy ha a tanár mondja le): az előre kifizetett díj automatikus visszautalása
// → null (nem volt online fizetés / már visszautalva) | { id, osszeg }; hibánál kivételt dob
async function oraVisszaterites(ora, ok) {
  if (!ora || !ora.stripe_payment_intent || ora.visszaterites_at) return null;
  let r;
  try {
    r = await K.stripe('refunds', { payment_intent: ora.stripe_payment_intent, 'metadata[ora_id]': String(ora.id), 'metadata[ok]': String(ok || 'lemondás').slice(0, 400) });
  } catch (e) {
    if (/already been refunded|charge_already_refunded/i.test(e.message)) r = { id: 'mar_visszautalva', amount: null };
    else throw e;
  }
  const most = new Date().toISOString();
  await K.supabase(`orak?id=eq.${ora.id}`, { method: 'PATCH', body: JSON.stringify({ visszaterites_at: most, visszaterites_id: r.id }) });
  const bef = await K.supabase(`befizetesek?stripe_payment_intent=eq.${encodeURIComponent(ora.stripe_payment_intent)}&select=id,osszeg,megjegyzes`, { method: 'GET' }).catch(() => []);
  for (const x of bef) {
    // a befizetés nullázódik (az egyenleg így helyes marad), a megjegyzés megőrzi az eredeti összeget
    await K.supabase(`befizetesek?id=eq.${x.id}`, { method: 'PATCH', body: JSON.stringify({ osszeg: 0, megjegyzes: `${x.megjegyzes || ''} – VISSZAUTALVA ${bpDatum(Date.now())} (${ft(x.osszeg)}, ${ok || 'lemondás'})`.slice(0, 1000) }) }).catch(() => {});
  }
  return { id: r.id, osszeg: r.amount ? Math.round(r.amount / 100) : (ora.ar || 0) };
}

// a tanár / admin mondta le (vagy jelölte díjmentesen elmaradtnak) az előre fizetett órát: visszautalás + értesítés
async function visszateritesLevel(t, ora, vissza) {
  const cimek = await tanitvanyCimek(t);
  if (!cimek.length) return;
  await K.level({ from: K.FELADO(), to: cimek, reply_to: K.CIMZETT(), subject: `Visszautaltam az óra díját – ${mikor(ora.kezdes)}`,
    html: T.sablon({ elonezet: 'Az óra elmarad, a díjat visszautaltam.', felirat: 'VISSZAUTALÁS', cim: 'Az óra díját visszautaltam',
      belso: p('Szia!') + p(`${esc(t.nev)} ${esc(mikor(ora.kezdes))}-kor kezdődő órája elmarad.`)
        + doboz(`Az előre kifizetett díjat (<b>${ft(vissza.osszeg)}</b>) visszautaltam arra a kártyára, amellyel fizettél. A bank általában 5–10 munkanapon belül jóváírja.`, '#1F6F64')
        + p('<br>Kérdés esetén válaszolj erre a levélre, vagy hívj: +36 30 216 5768.') }) });
}

/* ---------- a Stripe-webhook ága: a régi foglaló befizetve ---------- */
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

module.exports = {
  HETI_REND, SZUNET_PERC, ELORE_MIN_ORA, ELORE_MAX_NAP, HELY_ROVID, bpIdo, bpDatum, bpNap, foglaltSavok, szabadIdopontok, szabadE, percOsztalyra, tanitvanyAr,
  PROGRAM, ORA_PROGRAM, FOGLALO_FT, LEMONDASI_HATAR_ORA, DIJ_TOL, MEGEROSITES_ORA, ASZF_URL, HELY,
  ujToken, tokenHash, dijKoteles, elsoIngyenes, INGYENES_ELSO_ORA_VEGE, hatarIdo, mikor, cimzett, diakNev, keresztnev, ft,
  megerositoLevel, veglegesLevel, foglaloLevel, foglalasLevel, emlekeztetoLevel, lemondasLevel, tanitvanyCimek,
  tanitvanyEsOra, naptarSzinkron, foglaloFizetve, veglegesit, tanitvanyKeres,
  linkSzabaly, FELVETEL_FT, diakEmailJ, jelentkezesDij, fizetesInditas, oraFizetve, oraVisszaterites, visszateritesLevel, szolgaltatasOsztalyra,
  tanitvanyAzonositora, visszateroCimzett, tanitvanyOsztaly, takar,
};
