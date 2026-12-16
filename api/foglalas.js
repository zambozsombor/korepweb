/*
 * /api/foglalas – a foglalás e-mailes megerősítése (a levélben kapott link: /foglalas.html#t=<token>), foglaló nélkül
 *   GET  ?hely=online|papa|ugod&osztaly=N → a szabad időpontok (jelentkezési űrlap)
 *   GET  ?t=<token>  → csak lekérdezés (állapotot NEM változtat: a levelezők linkellenőrzése nem erősít meg semmit)
 *   POST { t, aszf: true, elallas: true } → rögzíti a hozzájárulásokat, és véglegesíti a foglalást
 *     (tanítványi adatlap / meglévő adatlap, óra, naptár, visszaigazoló levél)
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
  if (j.foglalo_statusz || j.statusz === 'vegleges') return 'kesz';
  if (j.statusz !== 'megerositesre_var') return 'lezart';
  if (!j.token_lejar || Date.parse(j.token_lejar) < Date.now()) return 'lejart';
  return 'nyitott';
}

function osszegzes(j) {
  const c = F.cimzett(j);
  return {
    allapot: allapot(j), cimzett: c.nev, szulo: c.szulo, diak: F.diakNev(j), osztaly: j.osztaly,
    kezdes: j.elso_ora_kezdes, perc: j.elso_ora_perc || 60, helyszin: F.HELY[j.helyszin] || j.helyszin,
    lejar: j.token_lejar, visszatero: !!j.visszatero, ingyenes: F.elsoIngyenes(j), lemondasi_hatar: j.elso_ora_kezdes ? F.hatarIdo(j.elso_ora_kezdes) : null,
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  try {
    if (req.method === 'GET' && req.query && req.query.hely) {
      // szabad időpontok a jelentkezési űrlaphoz: ?hely=online|papa|ugod&osztaly=4..12
      const hely = String(req.query.hely);
      const osztaly = Number(req.query.osztaly);
      if (!F.HELY_ROVID[hely] || !(osztaly >= 4 && osztaly <= 12)) return res.status(400).json({ ok: false, hiba: 'Hibás kérés.' });
      const perc = await F.percOsztalyra(osztaly);
      return res.status(200).json({ ok: true, perc, napok: await F.szabadIdopontok(hely, perc) });
    }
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
    if (a !== 'nyitott') return res.status(409).json({ ok: false, allapot: a, hiba: a === 'kesz' ? 'Ezt a foglalást már megerősítették.' : (a === 'lejart' ? 'A link lejárt. Kérem, foglaljon új időpontot, vagy jelezzen.' : 'A link érvénytelen.') });
    if (b.aszf !== true || b.elallas !== true) return res.status(400).json({ ok: false, hiba: 'A folytatáshoz mindkét nyilatkozatot be kell jelölni.' });

    const most = new Date().toISOString();
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 60) || null;
    await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify({ megerositve_at: most, megerosito_ip: ip, elallas_beleegyezes_at: most, aszf_elfogadva_at: j.aszf_elfogadva_at || most }) });
    const kesz = await F.veglegesit(Object.assign({}, j, { megerositve_at: most }));
    return res.status(200).json({ ok: true, kesz });
  } catch (e) {
    console.error('[foglalas]', e.message);
    return res.status(502).json({ ok: false, hiba: 'A megerősítést most nem sikerült rögzíteni. Próbálja újra pár perc múlva.' });
  }
};
