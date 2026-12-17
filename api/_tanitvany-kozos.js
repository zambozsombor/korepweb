/* Közös segédek az admin és a diák API-hoz (az _ előtag miatt nem önálló végpont) */
const K = require('./_8het-kozos.js');
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://duiskdduecldmkuylckb.supabase.co';
const ALAP_URL = 'https://www.papaimatek.hu';
const BUCKET = 'beadasok';

const kulcsFejlec = () => {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Object.assign({ apikey: key }, key && key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {});
};

async function felhasznalo(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!m) return null;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${m[1]}` } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? u : null;
}

// a diák fiókjához „tanítvány” jelölés (a menüben ettől jelenik meg a Feladataim)
async function tanitvanyJeloles(userId, ertek) {
  if (!userId) return;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, kulcsFejlec()),
    body: JSON.stringify({ app_metadata: { tanitvany: !!ertek } }),
  });
  if (!r.ok) console.error('[tanitvany] app_metadata', r.status, (await r.text()).slice(0, 200));
}

async function feltoltesiLink(utvonal) {
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/upload/sign/${BUCKET}/${utvonal}`, {
    method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, kulcsFejlec()), body: '{}',
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Tárhely ${r.status}: ${j.message || j.error || ''}`);
  const token = j.token || (new URL('http://x' + j.url).searchParams.get('token'));
  return { token, utvonal };
}

async function letoltesiLink(utvonal, mp) {
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/${BUCKET}/${utvonal}`, {
    method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, kulcsFejlec()), body: JSON.stringify({ expiresIn: mp || 3600 }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Tárhely ${r.status}: ${j.message || j.error || ''}`);
  return `${SUPABASE_URL}/storage/v1${j.signedURL || j.signedUrl}`;
}

async function fajlTorles(utvonalak) {
  if (!utvonalak.length) return;
  await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
    method: 'DELETE', headers: Object.assign({ 'Content-Type': 'application/json' }, kulcsFejlec()), body: JSON.stringify({ prefixes: utvonalak }),
  }).catch(() => {});
}

// a diák értesítési címe: az összekötött fiók e-mailje, ha nincs, a diák e-mailje
async function diakEmail(t) {
  if (t.user_id) {
    const p = await K.supabase(`profiles?id=eq.${t.user_id}&select=email`, { method: 'GET' }).catch(() => []);
    if (p[0] && p[0].email) return p[0].email;
  }
  return t.diak_email || null;
}

// papaimatek.hu e-mail sablon – a 2026-12-es arculat (Hanken Grotesk, patinazöld, sötét lábléc)
const F_SANS = "'Hanken Grotesk',Arial,Helvetica,sans-serif", F_SERIF = F_SANS;
const SZIN = { '#FFC21A': '#E0A63A', '#C9A227': '#E0A63A', '#1F6F64': '#1F7A6E' };
const gomb = (url, szoveg) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 6px"><tr><td style="background:#163F3A;border-radius:999px"><a href="${url}" style="display:inline-block;padding:14px 28px;font-family:${F_SANS};font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:999px">${K.esc(szoveg)}</a></td></tr></table>`;
const doboz = (html, szin) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 4px"><tr><td style="background:#F3F7F5;border-left:4px solid ${SZIN[szin] || szin || '#1F7A6E'};border-radius:0 12px 12px 0;padding:14px 18px;font-family:${F_SANS};font-size:16px;line-height:1.55;color:#14211F">${html}</td></tr></table>`;
const logo = (szin, hu) => `<a href="${ALAP_URL}/" style="font-family:${F_SANS};font-weight:600;font-size:24px;letter-spacing:-.02em;color:${szin};text-decoration:none">papaimatek<span style="color:${hu}">.hu</span></a>`;
function sablon({ elonezet, felirat, cim, belso, gombUrl, gombSzoveg, labjegyzet }) {
  return `<!doctype html><html lang="hu"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<link href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;600;700&display=swap" rel="stylesheet">
<style>@media (max-width:620px){.wrap{width:100%!important}.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:25px!important}.mobilrejt{display:none!important}}a{color:#1F7A6E}</style></head>
<body style="margin:0;padding:0;background:#F3F7F5">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${K.esc(elonezet || '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F7F5"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background:#FFFFFF;border-radius:20px;overflow:hidden;border:1px solid #DCE3E0">
<tr><td class="px" style="padding:22px 36px;border-bottom:1px solid #E6ECE9"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td>${logo('#14211F', '#1F7A6E')}</td>
<td class="mobilrejt" align="right" style="font-family:${F_SANS};font-size:13px;color:#5A6B67">matek korrepetálás · feladatbankok</td></tr></table></td></tr>
<tr><td class="px" style="padding:32px 36px 30px;font-family:${F_SANS};color:#14211F;font-size:16px;line-height:1.6">
${felirat ? `<p style="margin:0 0 14px"><span style="display:inline-block;background:#E3EFEB;color:#163F3A;font-family:${F_SANS};font-size:12px;font-weight:600;letter-spacing:.08em;padding:5px 12px;border-radius:999px">${K.esc(felirat)}</span></p>` : ''}
<h1 class="h1" style="margin:0 0 16px;font-family:${F_SANS};font-weight:600;font-size:28px;line-height:1.2;letter-spacing:-.01em;color:#14211F">${K.esc(cim)}</h1>
${belso}
${gombUrl ? gomb(gombUrl, gombSzoveg) : ''}
</td></tr>
<tr><td class="px" style="padding:22px 36px 24px;background:#152321;font-family:${F_SANS};font-size:13px;line-height:1.55;color:#B9C7C3">
<p style="margin:0 0 8px">${logo('#FFFFFF', '#9FD8CC').replace('font-size:24px', 'font-size:18px')}</p>
<p style="margin:0 0 8px">${labjegyzet || 'Zámbó Zsombor · matek korrepetálás Pápán, Ugodon és online'}</p>
<p style="margin:0;color:#8FA39E"><a href="mailto:papaimatek@gmail.com" style="color:#9FD8CC;text-decoration:none">papaimatek@gmail.com</a> · <a href="tel:+36302165768" style="color:#9FD8CC;text-decoration:none">+36 30 216 5768</a></p>
</td></tr>
</table></td></tr></table></body></html>`;
}
const hatarSzoveg = (h) => (h ? new Date(h).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest', month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' }) : null);
const p = (html) => `<p style="margin:0 0 12px">${html}</p>`;

async function ertesitDiak(t, kiadas, tipus) {
  const cim = await diakEmail(t);
  if (!cim) return { kuldve: false, ok: 'nincs e-mail-cím' };
  const nevek = String(t.nev || '').trim().split(/\s+/);
  const keresztnev = nevek.length > 1 ? nevek.slice(1).join(' ') : nevek[0] || '';
  const h = hatarSzoveg(kiadas.hatarido);
  const fel = (kiadas.feladatok || []).map((f) => `<li style="margin:0 0 4px">${K.esc(String(f.cim || '').replace(/^\d+\. o\. · /, ''))}</li>`).join('');
  let html, targy;
  const tanari = kiadas._tanari ? doboz(`Feltöltöttem a <b>javított megoldást</b> (${kiadas._tanari} fájl) – a Feladataim oldalon megnyithatod.`, '#1F6F64') : '';
  if (tipus === 'kesz') {
    targy = `Átnéztem: ${kiadas.cim}`;
    html = sablon({
      elonezet: 'Átnéztem a beadott megoldásodat.', felirat: 'ÁTNÉZETT FELADAT', cim: kiadas.cim,
      belso: p(`Szia ${K.esc(keresztnev)}!`) + p('Átnéztem a beadott megoldásodat. ✓')
        + (kiadas.visszajelzes ? doboz(`<b>Visszajelzés:</b><br>${K.esc(kiadas.visszajelzes).replace(/\n/g, '<br>')}`) : '') + tanari,
      gombUrl: `${ALAP_URL}/feladataim.html`, gombSzoveg: 'Megnézem',
    });
  } else if (tipus === 'javitando') {
    targy = `Javítandó: ${kiadas.cim}`;
    html = sablon({
      elonezet: 'Átnéztem a megoldásodat – van még rajta javítanivaló.', felirat: 'JAVÍTANDÓ FELADAT', cim: kiadas.cim,
      belso: p(`Szia ${K.esc(keresztnev)}!`) + p('Átnéztem a beadott megoldásodat, és van még rajta javítanivaló.')
        + (kiadas.visszajelzes ? doboz(`<b>Visszajelzés:</b><br>${K.esc(kiadas.visszajelzes).replace(/\n/g, '<br>')}`, '#C8432F') : '')
        + tanari + p('<br>A javított megoldást ugyanott töltheted fel, ahol az elsőt.'),
      gombUrl: `${ALAP_URL}/feladataim.html`, gombSzoveg: 'Javítás feltöltése',
    });
  } else {
    targy = `Új feladat: ${kiadas.cim}`;
    html = sablon({
      elonezet: h ? `Határidő: ${h}` : 'Új feladatot kaptál a papaimatek.hu-n.', felirat: 'ÚJ FELADAT', cim: kiadas.cim,
      belso: p(`Szia ${K.esc(keresztnev)}!`) + p('Új feladatot kaptál tőlem.')
        + (h ? doboz(`<b>Határidő:</b> ${K.esc(h)}`, '#FFC21A') : '')
        + (fel ? `<p style="margin:18px 0 6px;font-weight:800">Feladatok:</p><ul style="margin:0 0 8px;padding-left:22px">${fel}</ul>` : '')
        + (kiadas.leiras ? `<p style="margin:14px 0 0;white-space:pre-line">${K.esc(kiadas.leiras)}</p>` : '')
        + p('<br>A megoldásodat lefényképezve vagy PDF-ben töltheted fel a Feladataim oldalon.'),
      gombUrl: `${ALAP_URL}/feladataim.html`, gombSzoveg: 'Feladataim megnyitása',
    });
  }
  await K.level({ from: K.FELADO(), to: [cim], reply_to: K.CIMZETT(), subject: targy, html });
  return { kuldve: true, cim };
}

async function ertesitAdmin(t, k, fajlDb) {
  const kesve = k.hatarido && Date.parse(k.hatarido) < Date.now();
  const html = sablon({
    elonezet: `${t.nev} beadta: ${k.cim}`, felirat: 'BEADOTT FELADAT', cim: `${t.nev} beadta a feladatot`,
    belso: p(`<b>${K.esc(k.cim)}</b>`) + p(`${fajlDb} feltöltött fájl${kesve ? ' · <span style="color:#B53A27;font-weight:800">határidő után</span>' : ''}`),
    gombUrl: `${ALAP_URL}/admin/#/t/${t.id}`, gombSzoveg: 'Megnyitás az adminban', labjegyzet: 'Automatikus értesítő a papaimatek.hu admin felületéről.',
  });
  await K.level({ from: K.FELADO(), to: [K.CIMZETT()], subject: `Beadott feladat: ${t.nev} – ${k.cim}`, html });
}

// óralemondás / időpontmódosítás-kérés a diák felületéről → e-mail neked
async function ertesitAdminOra(t, ora, tipus, uzenet, javaslat) {
  const mikor = new Date(ora.kezdes).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest', month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' });
  const lem = tipus === 'lemondas';
  const html = sablon({
    elonezet: `${t.nev} ${lem ? 'lemondta' : 'módosítást kér'}: ${mikor}${lem && ora.kesoi_lemondas ? ' (24 órán belül)' : ''}`,
    felirat: lem ? 'ÓRALEMONDÁS' : 'IDŐPONTMÓDOSÍTÁS',
    cim: lem ? `${t.nev} lemondta az órát` : `${t.nev} időpontmódosítást kér`,
    belso: p(`<b>Óra:</b> ${K.esc(mikor)}`) + (javaslat ? doboz(`<b>Javasolt időpont:</b><br>${K.esc(javaslat).replace(/\n/g, '<br>')}`, '#C9A227') : '') + (uzenet ? doboz(`<b>Üzenet:</b><br>${K.esc(uzenet).replace(/\n/g, '<br>')}`) : '')
      + (lem && ora.kesoi_lemondas ? doboz(ora.fizetos ? `<b>24 órán belüli lemondás – díjköteles</b> (${Number(ora.ar || 0).toLocaleString('hu-HU')} Ft). A díj a tanítvány egyenlegén szerepel; ha elengeded, az óránál vedd ki a „fizetős” jelölést.` : '<b>24 órán belüli lemondás</b> – most még díjmentes (a szabály hatálybalépése előtt, vagy ingyenes óra).', '#C8432F') : '')
      + p(lem ? (ora.fizetos ? 'Az óra az adminban „lemondott, fizetős” lett, és kikerült a naptárból.' : 'Az óra az adminban automatikusan „lemondott” lett (díjmentes), és kikerült a naptárból. Ha mégis fizetős, jelöld az óránál.') : 'Az óra időpontját az adminban módosíthatod – a kérés ezzel automatikusan lezárul.'),
    gombUrl: `${ALAP_URL}/admin/#/orak`, gombSzoveg: 'Megnyitás az adminban', labjegyzet: 'Automatikus értesítő a papaimatek.hu admin felületéről.',
  });
  await K.level({ from: K.FELADO(), to: [K.CIMZETT()], subject: `${lem ? 'Óralemondás' : 'Időpontmódosítás'}${lem && ora.kesoi_lemondas ? ' (24 órán belül)' : ''}: ${t.nev} – ${mikor}`, html });
}

// válasz a diák időpontmódosítás-kérésére
async function ertesitDiakKerelem(t, ker, ora) {
  const cim = await diakEmail(t);
  if (!cim) return { kuldve: false, ok: 'nincs e-mail-cím' };
  const nevek = String(t.nev || '').trim().split(/\s+/);
  const keresztnev = nevek.length > 1 ? nevek.slice(1).join(' ') : nevek[0] || '';
  const fmt = (x) => new Date(x).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest', month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' });
  const atrakva = ora && ker.eredeti_kezdes && Date.parse(ora.kezdes) !== Date.parse(ker.eredeti_kezdes);
  const ok = ker.statusz === 'kesz';
  const html = sablon({
    elonezet: atrakva ? `Az órád új időpontja: ${fmt(ora.kezdes)}` : 'Válaszoltam az időpontmódosítás-kérésedre.',
    felirat: 'ÓRAIDŐPONT', cim: atrakva ? 'Új időpont' : (ok ? 'Válasz a kérésedre' : 'Most nem tudom áttenni az órát'),
    belso: p(`Szia ${K.esc(keresztnev)}!`)
      + (atrakva ? doboz(`<b>Új időpont:</b> ${K.esc(fmt(ora.kezdes))}<br><span style="color:#5b6670">Korábban: ${K.esc(fmt(ker.eredeti_kezdes))}</span>`, '#FFC21A') : '')
      + (ker.valasz ? doboz(`${K.esc(ker.valasz).replace(/\n/g, '<br>')}`, ok ? '#1F6F64' : '#C8432F') : ''),
    gombUrl: `${ALAP_URL}/feladataim.html#orak`, gombSzoveg: 'Óráim megnyitása',
  });
  await K.level({ from: K.FELADO(), to: [cim], reply_to: K.CIMZETT(), subject: atrakva ? `Új időpont: ${fmt(ora.kezdes)}` : 'Válasz az időpontmódosítás-kérésedre', html });
  return { kuldve: true, cim };
}

module.exports = { SUPABASE_URL, ALAP_URL, BUCKET, kulcsFejlec, felhasznalo, tanitvanyJeloles, feltoltesiLink, letoltesiLink, fajlTorles, diakEmail, ertesitDiak, ertesitAdmin, ertesitAdminOra, ertesitDiakKerelem, sablon, gomb, hatarSzoveg };
