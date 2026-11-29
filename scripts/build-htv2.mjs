// Halftime waterfall v2 data for the hub: referee crew free-throw ratings + each team's normal 1st-half live-ball turnovers.
// Crew rating (same method as the Nov 28 backtest): for every game, extra FTA vs what the two teams normally draw/allow,
// split across the refs; each ref's rating = sum of his extra FTA / (games + 25). Walks 2023-24 -> now in date order.
// Team normal: average 1st-half live-ball turnovers committed (= opponent 1st-half steals), this season (last season if < 5 games).
// Writes data/htv2.json. Weights were fit on 2024-25 + 2025-26 real DraftKings 2nd-half lines (Nov 29).
import fs from 'node:fs';
const read = f => fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
const seasons = ['ncaa2023', 'ncaa2024', 'ncaa2025', 'ncaa'].filter(s => fs.existsSync('data/' + s + '-games.json'));
const K = 25, REF = {};
for (const s of seasons) {
  const G = Object.values((read('data/' + s + '-games.json') || {}).games || {}).filter(g => g.teams && g.teams.length === 2 && g.teams.every(t => t.fga > 0)).sort((a, b) => a.date < b.date ? -1 : 1);
  const O = (read('data/' + s + '-officials.json') || {}).games || {};
  const T = {}; let lgN = 0, lgFT = 0;
  for (const g of G) {
    const o = O[g.id], [a, b] = g.teams;
    const ta = T[a.id], tb = T[b.id];
    let expFT = null;
    if (ta && tb && ta.n >= 5 && tb.n >= 5 && lgN > 200) { const LF = lgFT / lgN; expFT = (ta.ftm / ta.n + tb.fa / tb.n - LF) + (tb.ftm / tb.n + ta.fa / ta.n - LF); }
    const refs = o ? o.refs || [] : [];
    if (refs.length >= 2 && expFT != null) { const fx = ((a.fta + b.fta) - expFT) / refs.length; for (const r of refs) { const v = REF[r] = REF[r] || { n: 0, fx: 0 }; v.n++; v.fx += fx; } }
    for (const [t, u] of [[a, b], [b, a]]) { const v = T[t.id] = T[t.id] || { n: 0, ftm: 0, fa: 0 }; v.n++; v.ftm += t.fta; v.fa += u.fta; lgN++; lgFT += t.fta; }
  }
}
const refs = {}; for (const r in REF) refs[r] = [+(REF[r].fx / (REF[r].n + K)).toFixed(3), REF[r].n];
// team normal 1st-half live-ball turnovers
const live = s => { const G = (read('data/' + s + '-games.json') || {}).games || {}, L = (read('data/' + s + '-late.json') || {}).games || {}; const o = {};
  for (const id in L) { const g = G[id], r = L[id]; if (!g || !r || !g.teams || g.teams.length !== 2) continue; const [a, b] = g.teams; const ra = r[a.id], rb = r[b.id]; if (!ra || !rb || ra.length < 32) continue;
    (o[a.id] = o[a.id] || []).push(rb[28]); (o[b.id] = o[b.id] || []).push(ra[28]); }
  return o; };
const cur = live('ncaa'), prev = live('ncaa2025'), mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const teams = {}; for (const t of new Set([...Object.keys(cur), ...Object.keys(prev)])) { const c = cur[t] || [], p = prev[t] || []; teams[t] = c.length >= 5 ? +mean(c).toFixed(2) : p.length ? +mean(p).toFixed(2) : null; }
const weights = { b5050: [2.5267, 0.0711, 0.0669, 0.182, 0.2823, 0.2264, 0.0984, 0.6612, 0.3358, -0.1673], close: [2.4751, 0.0651, 0.064, 0.1722, 0.2668, 0.267, 0.1406, 0.6752, 0.3397, -0.1647] };
fs.writeFileSync('data/htv2.json', JSON.stringify({ updated: new Date().toISOString(), note: 'weights: const, threes, twos, whistle, real pace, fake pace, rest, crew, crew x whistle/10, 1H steals excess', weights, refs, teams, minRefGames: 15 }));
console.log('htv2: refs', Object.keys(refs).length, 'teams', Object.keys(teams).length);
