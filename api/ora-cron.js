/*
 * GET /api/ora-cron – naponta egyszer (Vercel Cron, vercel.json):
 *   1. emlékeztető e-mail a diáknak és a szülőnek a holnaputáni (budapesti naptári nap) órákról,
 *      a díjmentes lemondás határidejével (24 órás szabály);
 *   2. a lejárt megerősítő linkű jelentkezések „lejárt” státuszba kerülnek, és összefoglaló megy neked.
 * Kézi próba (levelet nem küld, csak kiírja, mit tenne): /api/ora-cron?proba=1  (Authorization: Bearer CRON_SECRET)
 * Környezeti változók: CRON_SECRET, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, JELENTKEZES_FROM
 */
const K = require('./_8het-kozos');
const F = require('./_foglalas-kozos');
const enc = encodeURIComponent;
const EMLEKEZTETO = false; // true-ra állítva újra kimennek a 2 nappal előtti emlékeztetők

// a budapesti naptári nap (YYYY-MM-DD) éjfele UTC-ben
function bpEjfel(datum) {
  const [y, m, d] = datum.split('-').map(Number);
  const tipp = Date.UTC(y, m - 1, d);
  for (const ora of [-1, -2]) { // CET: UTC+1, CEST: UTC+2
    const t = tipp + ora * 3600e3;
    const s = new Date(t).toLocaleString('sv-SE', { timeZone: 'Europe/Budapest' });
    if (s.startsWith(`${datum} 00:00`)) return t;
  }
  return tipp - 3600e3;
}
const bpNap = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const titok = process.env.CRON_SECRET;
  if (!titok || req.headers.authorization !== `Bearer ${titok}`) return res.status(401).json({ ok: false, hiba: 'Nincs jogosultság.' });
  const proba = req.query && (req.query.proba === '1' || req.query.proba === 'true');
  const ki = { emlekezteto: [], lejart: [], hibak: [] };

  try {
    // 1) emlékeztetők: a holnaputáni nap órái – KIKAPCSOLVA (Zsombor kérésére senki nem kap emlékeztetőt)
    const nap = bpNap(Date.now() + 2 * 864e5);
    const tol = new Date(bpEjfel(nap)).toISOString();
    const ig = new Date(bpEjfel(bpNap(Date.parse(tol) + 30 * 3600e3))).toISOString();
    const orak = await K.supabase(`orak?statusz=eq.tervezett&emlekezteto_at=is.null&tanitvany_id=not.is.null&kezdes=gte.${enc(tol)}&kezdes=lt.${enc(ig)}&select=*,tanitvanyok(*)&order=kezdes`, { method: 'GET' });
    for (const o of (EMLEKEZTETO ? orak : [])) {
      const t = o.tanitvanyok;
      if (!t || t.statusz === 'befejezett') continue;
      try {
        const cimek = await F.tanitvanyCimek(t);
        if (!cimek.length) { ki.hibak.push(`${t.nev}: nincs e-mail-cím`); continue; }
        ki.emlekezteto.push(`${t.nev} – ${F.mikor(o.kezdes)} → ${cimek.join(', ')}`);
        if (proba) continue;
        await F.emlekeztetoLevel(cimek, t, o);
        await K.supabase(`orak?id=eq.${o.id}`, { method: 'PATCH', body: JSON.stringify({ emlekezteto_at: new Date().toISOString() }) });
        await new Promise((r) => setTimeout(r, 600)); // Resend: legfeljebb 2 kérés/mp
      } catch (e) { ki.hibak.push(`${t.nev}: ${e.message.slice(0, 160)}`); }
    }

    // 2) lejárt megerősítő linkek
    const lejart = await K.supabase(`jelentkezesek?statusz=eq.megerositesre_var&foglalo_statusz=is.null&token_lejar=lt.${enc(new Date().toISOString())}&select=id,nev,diak_nev,elso_ora_kezdes,megerositve_at`, { method: 'GET' });
    for (const j of lejart) ki.lejart.push(`${F.diakNev(j)} – ${j.elso_ora_kezdes ? F.mikor(j.elso_ora_kezdes) : '?'}`);
    if (!proba && lejart.length) {
      await K.supabase(`jelentkezesek?id=in.(${lejart.map((j) => j.id).join(',')})&statusz=eq.megerositesre_var&foglalo_statusz=is.null`, { method: 'PATCH', body: JSON.stringify({ statusz: 'lejart', token_hash: null }) });
      await K.level({
        from: K.FELADO(), to: [K.CIMZETT()], subject: `Lejárt megerősítés: ${lejart.length} időpont felszabadult`,
        html: K.keret('Lejárt megerősítő linkek', `<p>Ezeknél nem érkezett megerősítés, az időpont felszabadult:</p><ul>${ki.lejart.map((x) => `<li>${K.esc(x)}</li>`).join('')}</ul><p>Új időpontot az admin Jelentkezők fülén küldhetsz.</p>`),
      }).catch((e) => ki.hibak.push(`összefoglaló: ${e.message.slice(0, 160)}`));
    }
  } catch (e) {
    console.error('[ora-cron]', e.message);
    return res.status(500).json({ ok: false, hiba: e.message.slice(0, 300), ...ki });
  }
  if (ki.hibak.length) console.error('[ora-cron]', ki.hibak.join(' | '));
  return res.status(200).json({ ok: true, proba, ...ki });
};
