/*
 * /api/foglalas – a foglalás e-mailes megerősítése (a levélben kapott link: /foglalas.html#t=<token>) és online kifizetése
 *   GET  ?hely=online|papa|ugod&osztaly=N → a szabad időpontok (jelentkezési űrlap)
 *   GET  ?t=<token>  → csak lekérdezés (állapotot NEM változtat: a levelezők linkellenőrzése nem erősít meg semmit)
 *   POST { t, aszf: true, elallas: true, szamla: { nev, irsz, varos, cim } }
 *     → rögzíti a hozzájárulásokat és a (szigorúan ellenőrzött) számlázási adatokat, majd
 *       - fizetős óránál (2026. dec. 17-től minden weboldalon foglalt óra): Stripe-fizetőoldal → { ok, fizetes_url };
 *         a foglalás a sikeres fizetés után, a Stripe-webhookban válik véglegessé (F.oraFizetve)
 *       - a még a régi szabály szerint ingyenes első óránál: azonnal véglegesít → { ok, kesz }
 */
const K = require('./_8het-kozos');
const F = require('./_foglalas-kozos');
const S = require('./_szamla-ellenorzes');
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

async function osszegzes(j) {
  const c = F.cimzett(j);
  const ingyenes = F.elsoIngyenes(j);
  // a számlázási adatok előtöltése: a jelentkezésből, visszatérő diáknál az adatlapról
  let sz = { nev: j.szamla_nev, irsz: j.szamla_irsz, varos: j.szamla_varos, cim: j.szamla_cim };
  if (!sz.nev && j.tanitvany_id) {
    const t = (await K.supabase(`tanitvanyok?id=eq.${j.tanitvany_id}&select=szamla_nev,szamla_irsz,szamla_varos,szamla_cim`, { method: 'GET' }).catch(() => []))[0];
    if (t) sz = { nev: t.szamla_nev, irsz: t.szamla_irsz, varos: t.szamla_varos, cim: t.szamla_cim };
  }
  return {
    ingyenes, fizetendo: !ingyenes, dij: ingyenes ? 0 : await F.jelentkezesDij(j).catch(() => null),
    szamla: ingyenes ? null : { nev: sz.nev || c.nev || '', irsz: sz.irsz || '', varos: sz.varos || '', cim: sz.cim || '' },
    allapot: allapot(j), cimzett: c.nev, szulo: c.szulo, diak: F.diakNev(j), osztaly: j.osztaly,
    kezdes: j.elso_ora_kezdes, perc: j.elso_ora_perc || 60, helyszin: F.HELY[j.helyszin] || j.helyszin,
    felvetel: !!j.felvetel, lejar: j.token_lejar, visszatero: !!j.visszatero, lemondasi_hatar: j.elso_ora_kezdes ? F.hatarIdo(j.elso_ora_kezdes) : null,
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
      return res.status(200).json({ ok: true, adat: await osszegzes(j) });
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
    const hozzajarulas = { megerositve_at: most, megerosito_ip: ip, elallas_beleegyezes_at: most, aszf_elfogadva_at: j.aszf_elfogadva_at || most };

    // a régi szabály szerint még ingyenes első óra: nincs fizetés, azonnal végleges
    if (F.elsoIngyenes(j)) {
      await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify(hozzajarulas) });
      const kesz = await F.veglegesit(Object.assign({}, j, { megerositve_at: most }));
      return res.status(200).json({ ok: true, kesz });
    }

    // fizetős óra: szigorú számlázási adatok → Stripe-fizetőoldal
    const sz = b.szamla && typeof b.szamla === 'object' ? b.szamla : {};
    const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max) : '');
    const e = await S.szamlaEllenoriz({ szamla_nev: str(sz.nev, 160), szamla_irsz: str(sz.irsz, 10), szamla_varos: str(sz.varos, 80), szamla_cim: str(sz.cim, 200) });
    if (!e.ok) return res.status(400).json({ ok: false, mezo: 'szamla', hiba: e.hiba });
    const dij = await F.jelentkezesDij(j);
    if (!dij) {
      console.error('[foglalas] nincs óradíj a jelentkezéshez', j.id);
      return res.status(502).json({ ok: false, hiba: 'Az óra díját most nem tudom kiszámolni. Kérem, hívjon (+36 30 216 5768), és rendezzük.' });
    }
    const adat = Object.assign({}, hozzajarulas, e.adat, { cim_ellenorizve: e.ellenorizve !== false });
    await K.supabase(`jelentkezesek?id=eq.${j.id}`, { method: 'PATCH', body: JSON.stringify(adat) });
    const url = await F.fizetesInditas(Object.assign({}, j, adat), dij);
    return res.status(200).json({ ok: true, fizetes_url: url });
  } catch (e) {
    console.error('[foglalas]', e.message);
    return res.status(502).json({ ok: false, hiba: /Stripe/.test(e.message) ? 'A fizetőoldalt most nem sikerült megnyitni. Próbálja újra pár perc múlva.' : 'A megerősítést most nem sikerült rögzíteni. Próbálja újra pár perc múlva.' });
  }
};
