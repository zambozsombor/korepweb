/*
 * GET /api/ertesito-cron – EGYSZERI értesítő a fióktulajdonosoknak az adatkezelési tájékoztató 1.6-os és 1.7-es változásáról.
 * Naponta fut (Vercel Cron, vercel.json), de csak a KEZDET-től számított 7 napon küld, utána nem csinál semmit (törölhető).
 *
 * Azért 7 napra osztva, mert a Resend ingyenes csomagja napi 100 levelet enged, és ebből a regisztrációs, szülői és
 * foglalási leveleknek is maradnia kell. 1. nap: a Matekozz-profilosok és a jóváhagyó szülők; 2–7. nap: a többi fiók
 * hatodrésze, az azonosító lenyomata szerint, így senki sem kap kétszer.
 *
 * Kézi próba (levelet nem küld, csak a darabszámot írja ki): /api/ertesito-cron?proba=1&nap=0..6  (Authorization: Bearer CRON_SECRET)
 * Környezeti változók: CRON_SECRET, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, JELENTKEZES_FROM
 */
const crypto = require('crypto');
const K = require('./_8het-kozos');

const KEZDET = '2026-12-29';                         // az első küldés napja (budapesti nap)
const HATAR = Date.parse('2026-12-28T13:00:00Z');    // aki ezután regisztrált, már az új tájékoztatót látta
const NAPOK = 7;
const NAPI_MAX = 80;
const TARGY = 'Adatkezelési tájékoztató változása';

const bpNap = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });
const napSzam = (most) => Math.round((Date.parse(bpNap(most)) - Date.parse(KEZDET)) / 864e5);
const csoport = (id, app) => (app ? 0 : 1 + (parseInt(crypto.createHash('md5').update(id).digest('hex').slice(0, 6), 16) % (NAPOK - 1)));
const jo = (e) => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(e);

async function fiokok() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY hiányzik');
  const url = process.env.SUPABASE_URL || 'https://duiskdduecldmkuylckb.supabase.co';
  const ki = [];
  for (let page = 1; page <= 20; page++) {
    const r = await fetch(`${url}/auth/v1/admin/users?page=${page}&per_page=1000`, { headers: Object.assign({ apikey: key }, key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) });
    if (!r.ok) throw new Error(`Supabase auth ${r.status}`);
    const l = (await r.json()).users || [];
    ki.push(...l);
    if (l.length < 1000) break;
  }
  return ki.filter((u) => u.email && u.email_confirmed_at && Date.parse(u.created_at) < HATAR);
}

function level(szulo) {
  const miert = szulo
    ? 'Azért írok, mert szülőként te hagytad jóvá a gyermeked Matekozz-fiókját.'
    : 'Azért írok, mert van fiókod nálunk.';
  const pontok = [
    'A statisztikában nincs név, e-mail-cím vagy beírt válasz. Egy véletlenszerű eszközazonosító van benne, amely bejelentkezett felhasználónál közvetve a fiókhoz köthető.',
    'Az adatokat a saját, Európai Unióban lévő adatbázisunkban tároljuk, legfeljebb 400 napig. Hirdető vagy elemző cég nem kapja meg.',
    'Az appban kikapcsolható: Profil → Névtelen használati statisztika.',
    'Az app 1.2.0-s verziójától a statisztika csak engedéllyel gyűjt (16 év alatt a szülőével). A tájékoztató már ezt is leírja.',
    'A már elküldött adatok törlését a papaimatek@gmail.com címen kérheted.',
  ];
  const eleje = ['Szia!', `Frissítettem a papaimatek.hu és a Matekozz Milóval! app adatkezelési tájékoztatóját. ${miert}`];
  const mi = 'A tájékoztató most leírja, hogy a Matekozz app 2026. december 10. óta használati statisztikát gyűjt, például arról, melyik leckét nyitják meg, és melyik feladat sikerül. A korábbi változat szerint az app nem használt analitikát, ez december 10. óta nem volt pontos.';
  const vege = szulo ? [] : [
    'Ha csak a weboldalt használod, rád ez a gyűjtés nem vonatkozik, nincs teendőd.',
    'Ha még nem múltál el 16 éves, kérlek, mutasd meg ezt a levelet a szülődnek is.',
  ];
  const link = 'https://www.papaimatek.hu/adatkezeles.html';
  const p = (s) => `<p style="margin:0 0 12px">${s}</p>`;
  const html = K.keret(TARGY, [
    ...eleje.map((s) => p(K.esc(s))),
    p(`<b>Mi változott?</b> ${K.esc(mi)}`),
    p('<b>Mit érdemes tudni?</b>'),
    `<ul style="margin:0 0 12px;padding-left:20px">${pontok.map((s) => `<li style="margin:0 0 6px">${K.esc(s)}</li>`).join('')}</ul>`,
    ...vege.map((s) => p(K.esc(s))),
    p(`A teljes tájékoztató: <a href="${link}" style="color:#1F7A6E">papaimatek.hu/adatkezeles.html</a>`),
    p('Üdvözlettel,<br>Zámbó Zsombor<br>papaimatek.hu'),
  ].join(''));
  const text = [...eleje, `Mi változott? ${mi}`, `Mit érdemes tudni?\n${pontok.map((s) => `- ${s}`).join('\n')}`, ...vege,
    `A teljes tájékoztató: ${link}`, 'Üdvözlettel,\nZámbó Zsombor\npapaimatek.hu'].join('\n\n');
  return { html, text };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const titok = process.env.CRON_SECRET;
  if (!titok || req.headers.authorization !== `Bearer ${titok}`) return res.status(401).json({ ok: false, hiba: 'Nincs jogosultság.' });
  const proba = !!(req.query && req.query.proba === '1');
  const nap = proba && req.query.nap != null ? Number(req.query.nap) : napSzam(Date.now());
  if (!(nap >= 0 && nap < NAPOK)) return res.status(200).json({ ok: true, nap, kuldve: 0, megjegyzes: 'Ma nincs küldés.' });

  try {
    const lista = await fiokok();
    const app = new Set(((await K.supabase('app_profiles?select=user_id&limit=5000', { method: 'GET' })) || []).map((s) => s.user_id));
    const cimek = new Map(); // cím → szülő-e
    lista.filter((u) => csoport(u.id, app.has(u.id)) === nap).forEach((u) => cimek.set(u.email.trim().toLowerCase(), false));
    if (nap === 0) {
      const fiokCimek = new Set(lista.map((u) => u.email.trim().toLowerCase()));
      const szulok = (await K.supabase('app_parental_consent?select=parent_email&status=eq.approved&limit=5000', { method: 'GET' })) || [];
      szulok.forEach((s) => { const e = String(s.parent_email || '').trim().toLowerCase(); if (e && !fiokCimek.has(e)) cimek.set(e, true); });
    }
    const kinek = [...cimek].filter(([e]) => jo(e)).sort(([a], [b]) => (a < b ? -1 : 1));
    const osszegzes = { ok: true, proba, nap, kuldve: kinek.length, hibas_cim: cimek.size - kinek.length };
    if (kinek.length > NAPI_MAX) throw new Error(`Túl sok címzett egy napra: ${kinek.length}`);
    if (!proba && kinek.length) {
      const r = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        // ugyanaz a kulcs egy napon belül: ha a cron kétszer indul, a Resend nem küldi ki újra
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `adatkezeles-1-6-nap-${nap}` },
        body: JSON.stringify(kinek.map(([e, szulo]) => ({ from: K.FELADO(), to: [e], reply_to: K.CIMZETT(), subject: TARGY, ...level(szulo) }))),
      });
      if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
    }
    console.log('[ertesito-cron]', JSON.stringify(osszegzes));
    return res.status(200).json(osszegzes);
  } catch (e) {
    console.error('[ertesito-cron]', e.message);
    return res.status(502).json({ ok: false, nap, hiba: e.message.slice(0, 300) });
  }
};
