/*
 * Vercel serverless függvény: POST /api/jelentkezes – jelentkezés az első (ingyenes) órára, választott pontos időponttal
 *   - szülő vagy nagykorú diák: az ÁSZF és az elállási nyilatkozat elfogadása után azonnal a foglaló fizetőoldalára megy
 *     (az időpont 40 percig foglalt); a válasz: { ok, url }
 *   - 18 év alatti diák: az időpont 24 órára foglalt, a szülő e-mailben kapja a megerősítő + fizető linket; a válasz: { ok, szulo }
 * A befizetést a /api/stripe-webhook dolgozza fel (tanítvány, első óra, naptár, visszaigazolás).
 *
 * Környezeti változók: SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, JELENTKEZES_FROM, (JELENTKEZES_TO), STRIPE_SECRET_KEY
 */
const K = require('./_8het-kozos');
const F = require('./_foglalas-kozos');
const ENGEDETT = ['https://www.papaimatek.hu', 'https://papaimatek.hu'];
const KI = { szulo: 'szülő (a gyermeke nevében)', diak: 'diák (a saját nevében)' };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DIREKT_TARTAS_PERC = 40; // szülőnél / nagykorúnál ennyi ideig foglalt az időpont a fizetésig

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max) : '');
const esc = K.esc;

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
    szulo_nev: str(b.szulo_nev, 120),
    szulo_email: str(b.szulo_email, 160),
    szamla_nev: str(b.szamla_nev, 160),
    szamla_irsz: str(b.szamla_irsz, 10),
    szamla_varos: str(b.szamla_varos, 80),
    szamla_cim: str(b.szamla_cim, 200),
  };
  if (d.ki === 'szulo') { d.nagykoru = false; d.szulo_nev = d.nev; d.szulo_email = d.email; }
  if (d.ki === 'diak') { d.diak_nev = d.nev; if (d.nagykoru) { d.szulo_nev = ''; d.szulo_email = ''; } }
  d.direkt = d.ki === 'szulo' || d.nagykoru; // ő maga a megrendelő → rögtön fizethet
  const hibak = [];
  if (!KI[d.ki]) hibak.push('ki jelentkezik');
  if (d.nev.length < 2) hibak.push('név');
  if (d.telefon.replace(/\D/g, '').length < 8) hibak.push('telefonszám');
  if (!EMAIL.test(d.email)) hibak.push('e-mail-cím');
  if (d.osztaly < 4 || d.osztaly > 12) hibak.push('osztály');
  if (!F.HELY_ROVID[d.helyszin]) hibak.push('helyszín');
  if (!Date.parse(d.kezdes)) hibak.push('időpont');
  if (d.ki === 'szulo' && d.diak_nev.length < 2) hibak.push('a gyermek neve');
  if (d.ki === 'diak' && !d.nagykoru) {
    if (d.szulo_nev.length < 2) hibak.push('a szülő neve');
    if (!EMAIL.test(d.szulo_email)) hibak.push('a szülő e-mail-címe');
    else if (d.szulo_email.toLowerCase() === d.email.toLowerCase()) hibak.push('a szülő e-mail-címe (a sajátodtól eltérő legyen)');
  }
  if (d.szamla_nev.length < 2) hibak.push('számlázási név');
  if (!/^\d{4}$/.test(d.szamla_irsz)) hibak.push('irányítószám');
  if (d.szamla_varos.length < 2) hibak.push('település');
  if (d.szamla_cim.length < 3) hibak.push('utca, házszám');
  if (b.aszf !== true) hibak.push('a feltételek elfogadása');
  if (d.direkt && b.elallas !== true) hibak.push('a 14 napon belüli kezdés kérése');
  return { d, hibak };
}

function sorok(d) {
  const s = [['Jelentkező', KI[d.ki]], [d.ki === 'szulo' ? 'Szülő neve' : 'Diák neve', d.nev]];
  if (d.ki === 'szulo') s.push(['A gyermek neve', d.diak_nev]);
  s.push(['Telefon', d.telefon], ['E-mail', d.email]);
  if (d.ki === 'diak') s.push(d.nagykoru ? ['Életkor', 'nagykorú (18+)'] : ['Szülő', `${d.szulo_nev} <${d.szulo_email}>`]);
  s.push(
    [d.ki === 'szulo' ? 'A gyermek osztálya' : 'Osztály', `${d.osztaly}. osztály`],
    ['Első óra', `${F.mikor(d.kezdes)} (${d.perc} perc)`],
    ['Helyszín', F.HELY[d.helyszin]],
    ['Számlázás', `${d.szamla_nev}, ${d.szamla_irsz} ${d.szamla_varos}, ${d.szamla_cim}`],
  );
  return s;
}

function ertesitoLevel(d) {
  const s = sorok(d);
  const td = 'border-bottom:1px solid #E6E9E2';
  const allapot = d.direkt ? 'A jelentkező most a foglaló fizetőoldalán van. Ha fizet, „✅ Első óra végleges” levelet kapsz; ha nem, az időpont 40 perc múlva felszabadul.'
    : `A szülő (${d.szulo_email}) megkapta a megerősítő linket; az időpont 24 óráig foglalt.`;
  return {
    from: K.FELADO(), to: [K.CIMZETT()], reply_to: d.email,
    subject: `Új jelentkezés: ${d.diak_nev || d.nev} – ${F.mikor(d.kezdes)} (${F.HELY_ROVID[d.helyszin]})`,
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1D2733">
<h2 style="margin:0 0 12px;color:#1F6F64">Új jelentkezés – papaimatek.hu</h2>
<table cellpadding="7" style="border-collapse:collapse">${s.map(([k, v]) => `<tr><td style="vertical-align:top;color:#5B6672;white-space:nowrap;${td}"><b>${esc(k)}</b></td><td style="${td}">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>
<p style="margin-top:16px">${esc(allapot)}</p>
<p><a href="tel:${esc(d.telefon.replace(/[^\d+]/g, ''))}">Hívás: ${esc(d.telefon)}</a> · Ha válaszolsz erre a levélre, a jelentkezőnek megy.</p></div>`,
    text: `${s.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${allapot}`,
  };
}

// a kiskorú diák visszaigazolása (a szülő külön levelet kap a megerősítéshez)
function diakLevel(d) {
  return {
    from: K.FELADO(), to: [d.email], reply_to: K.CIMZETT(), subject: 'Megkaptam a jelentkezést – papaimatek.hu',
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1D2733;line-height:1.55"><p>Szia ${esc(F.keresztnev(d.nev))}!</p>
<p>Köszönöm, hogy jelentkeztél. Az első órád időpontját 24 órára lefoglaltam: <b>${esc(F.mikor(d.kezdes))}</b> (${esc(F.HELY[d.helyszin])}).</p>
<p>A foglalást a szüleid erősítik meg: ${esc(d.szulo_nev)} (${esc(d.szulo_email)}) most kapott tőlem egy e-mailt. Ha 24 órán belül nem erősítik meg, az időpont felszabadul.</p>
<p>Üdvözlettel:<br>Zámbó Zsombor<br>+36 30 216 5768 · papaimatek.hu</p></div>`,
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

  const { d, hibak } = ellenoriz(b);
  if (hibak.length) return res.status(400).json({ ok: false, hiba: `Hiányzó vagy hibás adat: ${hibak.join(', ')}.` });

  try {
    d.perc = await F.percOsztalyra(d.osztaly);
    d.kezdes = new Date(Date.parse(d.kezdes)).toISOString();
    if (!(await F.szabadE(d.helyszin, d.perc, d.kezdes))) return res.status(409).json({ ok: false, foglalt: true, hiba: 'Ez az időpont közben foglalt lett. Kérlek, válassz másikat.' });

    const most = new Date();
    const token = F.ujToken();
    const lejar = d.direkt
      ? new Date(most.getTime() + DIREKT_TARTAS_PERC * 60e3)
      : new Date(Math.min(most.getTime() + F.MEGEROSITES_ORA * 3600e3, Date.parse(d.kezdes) - 3600e3));
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 60) || null;
    const sor = {
      ki: d.ki, nev: d.nev, telefon: d.telefon, email: d.email, osztaly: d.osztaly, helyszin: d.helyszin, idopontok: [], forras: d.forras || null,
      diak_nev: d.diak_nev, nagykoru: d.nagykoru, szulo_nev: d.szulo_nev || null, szulo_email: d.szulo_email || null,
      szamla_nev: d.szamla_nev, szamla_irsz: d.szamla_irsz, szamla_varos: d.szamla_varos, szamla_cim: d.szamla_cim,
      aszf_elfogadva_at: most.toISOString(), statusz: 'megerositesre_var',
      elso_ora_kezdes: d.kezdes, elso_ora_perc: d.perc, token_hash: F.tokenHash(token), token_lejar: lejar.toISOString(),
    };
    if (d.direkt) Object.assign(sor, { megerositve_at: most.toISOString(), megerosito_ip: ip, elallas_beleegyezes_at: most.toISOString() });
    const j = (await K.supabase('jelentkezesek', { method: 'POST', body: JSON.stringify(sor) }))[0];

    // párhuzamos foglalás ellen: ha közben valaki más (korábbi azonosítóval) ugyanide foglalt, ez visszalép
    const t0 = Date.parse(d.kezdes), t1 = t0 + d.perc * 60e3, sz = F.SZUNET_PERC * 60e3;
    const utkozo = (await F.foglaltSavok(t0, t1, j.id)).some((x) => !(x.ok === 'tartas' && x.id > j.id) && t0 < x.e + sz && t1 > x.s - sz);
    if (utkozo) {
      await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify({ statusz: 'lejart', token_hash: null }) }).catch(() => {});
      return res.status(409).json({ ok: false, foglalt: true, hiba: 'Ezt az időpontot közben valaki lefoglalta. Kérlek, válassz másikat.' });
    }

    await K.level(ertesitoLevel(d)).catch((e) => console.error('[jelentkezes] értesítő:', e.message));
    if (d.direkt) {
      const url = await F.fizetoOldal(j, elonezet ? origin : 'https://www.papaimatek.hu', token);
      return res.status(200).json({ ok: true, url });
    }
    await F.megerositoLevel(j, token);
    await K.level(diakLevel(d)).catch((e) => console.error('[jelentkezes] diák-visszaigazolás:', e.message));
    return res.status(200).json({ ok: true, szulo: d.szulo_email });
  } catch (e) {
    console.error('[jelentkezes]', e.message);
    return res.status(502).json({ ok: false, hiba: 'A jelentkezést most nem sikerült elküldeni.' });
  }
};
