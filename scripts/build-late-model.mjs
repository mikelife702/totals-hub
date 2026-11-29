// Late-game model for the hub's live "last minutes" card (college).
// League table: average points both teams score in the rest of regulation, by the margin at 10:00 / 5:00 / 4:00 left.
// Team tendencies: each team's late (last-5-min) points scored and allowed vs that league table, shrunk; this season full weight, last season half.
// Reads data/ncaa2023|2024|2025-late.json (+ games) and data/ncaa-late.json (+ data/ncaa-games.json) for the current season.
// Writes data/late-model.json.
import fs from 'node:fs';
const read = f => fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
const BANDS = [[0, 2], [3, 5], [6, 8], [9, 11], [12, 14], [15, 19], [20, 999]];
const band = m => BANDS.findIndex(([x, y]) => m >= x && m <= y);
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const past = ['ncaa2023', 'ncaa2024', 'ncaa2025'].filter(s => fs.existsSync('data/' + s + '-late.json'));
const cur = fs.existsSync('data/ncaa-late.json') ? 'ncaa' : null;
// checkpoints: [scoreAt index, points-from-there index, minutes]
const CK = { 10: [23, 17, 10], 5: [8, 2, 5], 4: [9, 6, 4] };
const acc = {}; for (const k in CK) acc[k] = BANDS.map(() => []);
const closes = [];
// overtime chance by margin at each checkpoint (Nov 29; games marked by fix-ot / applyOT: mins > 40)
const OTB = [[0, 0], [1, 2], [3, 4], [5, 6], [7, 9], [10, 999]], otb = m => OTB.findIndex(([x, y]) => m >= x && m <= y);
const otAcc = {}; for (const k in CK) otAcc[k] = OTB.map(() => [0, 0]); const otPts = [];
const seasons = [...past, ...(cur ? [cur] : [])];
const rows = {};
for (const s of seasons) {
  const G = (read('data/' + s + '-games.json') || {}).games || {}, L = (read('data/' + s + '-late.json') || {}).games || {};
  rows[s] = [];
  for (const id in L) {
    const r = L[id], g = G[id]; if (!r || !g || !g.teams || g.teams.length !== 2) continue;
    const [a, b] = g.teams, ra = r[a.id], rb = r[b.id]; if (!ra || !rb || ra.length < 24) continue;
    for (const k in CK) { const [si, pi] = CK[k]; acc[k][band(Math.abs(ra[si] - rb[si]))].push(ra[pi] + rb[pi]); }
    if (g.otChecked) { const ot = g.mins > 40; for (const k in CK) { const c = otAcc[k][otb(Math.abs(ra[CK[k][0]] - rb[CK[k][0]]))]; c[0]++; if (ot) c[1]++; }
      if (ot) { const x = a.pts + b.pts - (ra[9] + ra[6] + rb[9] + rb[6]); if (x > 0 && x <= 80) otPts.push(x); } }
    if (g.lines && g.lines.close) closes.push(g.lines.close);
    rows[s].push({ date: g.date, a: a.id, b: b.id, ra, rb });
  }
}
// halftime OT re-pricing (Nov 29): P(OT | opening spread band, favorite's halftime margin) vs P(OT | spread band)
const HSB = [[0, 3.5], [4, 8], [8.5, 12], [12.5, 999]], HHB = [[-99, -6], [-5, -1], [0, 5], [6, 10], [11, 15], [16, 99]];
const hcell = HSB.map(() => HHB.map(() => [0, 0])), hsp = HSB.map(() => [0, 0]);
for (const s of seasons) { const G = (read('data/' + s + '-games.json') || {}).games || {};
  for (const g of Object.values(G)) { if (!g.otChecked || !g.halves || !g.lines || g.lines.spreadOpen == null || !g.teams || g.teams.length !== 2) continue;
    const h = g.teams.find(t => t.home), w = g.teams.find(t => !t.home); if (!h || !w || !g.halves[h.id] || !g.halves[w.id]) continue;
    const fav = g.lines.spreadOpen <= 0 ? h : w, dog = fav === h ? w : h, m = g.halves[fav.id][0].pts - g.halves[dog.id][0].pts, sp = Math.abs(g.lines.spreadOpen);
    const i = HSB.findIndex(([x, y]) => sp >= x && sp <= y), j = HHB.findIndex(([x, y]) => m >= x && m <= y); if (i < 0 || j < 0) continue;
    const ot = g.mins > 40 ? 1 : 0; hcell[i][j][0]++; hcell[i][j][1] += ot; hsp[i][0]++; hsp[i][1] += ot; } }
const otHalf = { sb: HSB, hb: HHB, p: hcell.map(r => r.map(([n, o]) => n >= 40 ? +(o / n).toFixed(3) : null)), n: hcell.map(r => r.map(c => c[0])), sp: hsp.map(([n, o]) => n ? +(o / n).toFixed(3) : null) };
const table = {}; for (const k in CK) table[k] = acc[k].map(v => v.length ? +mean(v).toFixed(2) : null);
const n = {}; for (const k in CK) n[k] = acc[k].map(v => v.length);
// per-team share of the 5:00 table (each team's own last-5 points vs half the band average)
const teamAvg5 = BANDS.map((_, i) => table[5][i] / 2);
const T = {};
const add = (s, w) => {
  for (const x of rows[s] || []) {
    const bd = band(Math.abs(x.ra[8] - x.rb[8]));
    for (const [t, o, rt] of [[x.a, x.b, x.ra], [x.b, x.a, x.rb]]) {
      const res = rt[2] - teamAvg5[bd];
      const A = T[t] = T[t] || { o: 0, d: 0, no: 0, nd: 0 }, B = T[o] = T[o] || { o: 0, d: 0, no: 0, nd: 0 };
      A.o += w * res; A.no += w; B.d += w * res; B.nd += w;
    }
  }
};
if (past.length) add(past[past.length - 1], 0.5);
if (cur) add(cur, 1);
const K = 12, teams = {};
for (const t in T) teams[t] = { off: +(T[t].o / (T[t].no + K)).toFixed(2), def: +(T[t].d / (T[t].nd + K)).toFixed(2), n: Math.round(T[t].no) };
fs.writeFileSync('data/late-model.json', JSON.stringify({ updated: new Date().toISOString(), bands: BANDS.map(([x, y]) => y > 99 ? x + '+' : x + '–' + y), table, n, teams, seasons, avgClose: +mean(closes).toFixed(2), last10: +mean(acc[10].flat()).toFixed(2),
  ot: { bands: OTB.map(([x, y]) => y > 99 ? x + '+' : x === y ? String(x) : x + '–' + y), p: Object.fromEntries(Object.keys(CK).map(k => [k, otAcc[k].map(([n, o]) => n ? +(o / n).toFixed(3) : null)])), n: Object.fromEntries(Object.keys(CK).map(k => [k, otAcc[k].map(c => c[0])])), pts: otPts.length ? +mean(otPts).toFixed(1) : 17 }, otHalf }));
console.log('late model: table', JSON.stringify(table), 'teams', Object.keys(teams).length, 'OT pts', otPts.length ? mean(otPts).toFixed(1) : '-', 'OT p@4', JSON.stringify(otAcc[4].map(([n, o]) => n ? (o / n).toFixed(3) : null)));
