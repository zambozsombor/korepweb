/*
 * /api/foglalas – az első óra megerősítése és a foglaló befizetése (a levélben kapott link: /foglalas.html#t=<token>)
 *   GET  ?t=<token>  → csak lekérdezés (állapotot NEM változtat: a levelezők linkellenőrzése nem erősít meg semmit)
 *   POST { t, aszf: true, elallas: true } → rögzíti a hozzájárulásokat, és visszaadja a Stripe fizetőoldal URL-jét
 * A befizetést a /api/stripe-webhook dolgozza fel (metadata.program = 'foglalo-egyeni').
 */
const K = require('./_8het-kozos');
const F = require('./_foglalas-kozos');
const ENGEDETT = ['https://www.papaimatek.hu', 'https://papaimatek.hu'];

async function keres(token) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(String(token || ''))) return null;
  const sor = (await K.supabase(`jelentkezesek?token_hash=eq.${F.tokenHash(token)}&select=*`, { method: 'GET' }))[0];
  return sor || null;
}

function allapot(j) {
  if (!j) return 'ervenytelen';
  if (j.foglalo_statusz) return 'kesz';
  if (j.statusz !== 'megerositesre_var') return 'lezart';
  if (!j.token_lejar || Date.parse(j.token_lejar) < Date.now()) return 'lejart';
  return 'nyitott';
}

function osszegzes(j) {
  const c = F.cimzett(j);
  return {
    allapot: allapot(j), cimzett: c.nev, szulo: c.szulo, diak: F.diakNev(j), osztaly: j.osztaly,
    kezdes: j.elso_ora_kezdes, perc: j.elso_ora_perc || 60, helyszin: F.HELY[j.helyszin] || j.helyszin,
    lejar: j.token_lejar, foglalo: F.FOGLALO_FT, lemondasi_hatar: j.elso_ora_kezdes ? F.hatarIdo(j.elso_ora_kezdes) : null,
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  try {
    if (req.method === 'GET') {
      const j = await keres(req.query && req.query.t);
      if (!j) return res.status(404).json({ ok: false, allapot: 'ervenytelen' });
      return res.status(200).json({ ok: true, adat: osszegzes(j) });
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ ok: false }); }
    const origin = req.headers.origin || '';
    const elonezet = /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin);
    if (origin && !ENGEDETT.includes(origin) && !elonezet) return res.status(403).json({ ok: false, hiba: 'Nem engedélyezett forrás.' });
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
    if (!b || typeof b !== 'object') return res.status(400).json({ ok: false, hiba: 'Hibás kérés.' });

    const j = await keres(b.t);
    const a = allapot(j);
    if (a !== 'nyitott') return res.status(409).json({ ok: false, allapot: a, hiba: a === 'kesz' ? 'Ezt a foglalást már megerősítették.' : (a === 'lejart' ? 'A link lejárt. Kérem, jelezzen, és új időpontot küldök.' : 'A link érvénytelen.') });
    if (b.aszf !== true || b.elallas !== true) return res.status(400).json({ ok: false, hiba: 'A folytatáshoz mindkét nyilatkozatot be kell jelölni.' });

    const most = new Date().toISOString();
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 60) || null;
    await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify({ megerositve_at: most, megerosito_ip: ip, elallas_beleegyezes_at: most }) });

    const c = F.cimzett(j);
    const alap = elonezet ? origin : 'https://www.papaimatek.hu';
    // a Stripe-munkamenet 30 perc és 24 óra között járhat le; a link lejártáig, de legalább 31 percig él
    const lejar = Math.max(Math.floor(Date.now() / 1000) + 31 * 60, Math.min(Math.floor(Date.parse(j.token_lejar) / 1000), Math.floor(Date.now() / 1000) + 23 * 3600));
    const sess = await K.stripe('checkout/sessions', {
      mode: 'payment',
      locale: 'hu',
      customer_email: c.email,
      client_reference_id: `J${j.id}`,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'huf',
      'line_items[0][price_data][unit_amount]': String(F.FOGLALO_FT * 100), // a Stripe a HUF-ot két tizedessel kéri
      'line_items[0][price_data][product_data][name]': 'Foglaló – első matekóra (visszajár)',
      'line_items[0][price_data][product_data][description]': `${F.diakNev(j)} · ${F.mikor(j.elso_ora_kezdes)}. Ha a diák megjelenik, az óra után visszautalom.`,
      'metadata[program]': F.PROGRAM,
      'metadata[jelentkezes_id]': String(j.id),
      'payment_intent_data[description]': `Foglaló – első óra – ${F.diakNev(j)}`,
      'payment_intent_data[metadata][program]': F.PROGRAM,
      'payment_intent_data[metadata][jelentkezes_id]': String(j.id),
      expires_at: String(lejar),
      success_url: `${alap}/foglalas.html?fizetes=sikeres`,
      cancel_url: `${alap}/foglalas.html?fizetes=megszakitva`,
    });
    await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify({ stripe_session_id: sess.id }) }).catch(() => {});
    return res.status(200).json({ ok: true, url: sess.url });
  } catch (e) {
    console.error('[foglalas]', e.message);
    return res.status(502).json({ ok: false, hiba: 'A fizetőoldalt most nem sikerült megnyitni. Próbálja újra pár perc múlva.' });
  }
};
