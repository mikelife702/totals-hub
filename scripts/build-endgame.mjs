// Endgame tables for the hub's last-minutes card (down-the-stretch live program).
// From play-by-play timelines (data/<season>-runs.json) + games files:
//  - pts[k][band]: average points scored the rest of regulation with k minutes left (k = 5,4,3,2,1), by |margin|
//  - ot[k][band]: share of games that went to overtime, by |margin| at k minutes left
//  - move[k]: |margin| at k (5,4,3) → share in each band at 2:00, and points left
// Usage: node scripts/build-endgame.mjs  (reads the seasons listed below that exist; writes data/endgame.json)
import fs from 'fs';
import path from 'path';
const DATA = 'data';
const SEASONS = [['ncaa2024', 'ncaa2024'], ['ncaa2025', 'ncaa2025'], ['ncaa', 'ncaa']]; // [runs file prefix, games file prefix]
const BANDS = [[0, 2], [3, 5], [6, 8], [9, 11], [12, 14], [15, 19], [20, 999]];
const MOVE = [[0, 3], [4, 6], [7, 10], [11, 13], [14, 999]];
const MARKS = [5, 4, 3, 2, 1];
const OTB = [[0, 0], [1, 2], [3, 4], [5, 6], [7, 9], [10, 999]]; // same bands as late-model.json ot
const bi = (B, m) => B.findIndex(([x, y]) => m >= x && m <= y);
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const rows = [];
for (const [rp, gp] of SEASONS) {
  const rf = path.join(DATA, rp + '-runs.json'), gf = path.join(DATA, gp + '-games.json');
  if (!fs.existsSync(rf) || !fs.existsSync(gf)) { console.log('skip', rp); continue; }
  const R = JSON.parse(fs.readFileSync(rf)).games, G = JSON.parse(fs.readFileSync(gf)).games;
  let n = 0;
  for (const id in R) {
    const r = R[id], g = G[id];
    if (!r || !r.e || !g || !g.teams || g.teams.length !== 2) continue;
    const ev = r.e.split(';').map(x => x.match(/^(\d+)([ha])(.)$/)).filter(Boolean).map(m => ({ t: +m[1], s: m[2], p: '123'.includes(m[3]) ? +m[3] : 0 }));
    const tot = g.teams[0].pts + g.teams[1].pts, all = ev.reduce((a, e) => a + e.p, 0);
    if (Math.abs(all - tot) > 2) continue; // timeline must match the box score
    const reg = ev.filter(e => e.t <= 2400), regPts = reg.reduce((a, e) => a + e.p, 0);
    const at = sec => { let h = 0, a = 0; for (const e of reg) { if (e.t > sec) break; if (e.s === 'h') h += e.p; else a += e.p; } return Math.abs(h - a); };
    const left = sec => reg.filter(e => e.t > sec).reduce((a, e) => a + e.p, 0);
    const o = { ot: tot - regPts > 0 && at(2400) === 0 ? 1 : 0 }; // OT only if tied at the end of regulation (some timelines carry stray plays past 40:00)
    for (const k of MARKS) { o['m' + k] = at(2400 - 60 * k); o['p' + k] = left(2400 - 60 * k); }
    rows.push(o); n++;
  }
  console.log(rp, n, 'games');
}
const out = { built: new Date().toISOString(), games: rows.length, bands: BANDS.map(b => b[1] > 99 ? b[0] + '+' : b[0] + '–' + b[1]), otBands: OTB.map(b => b[1] > 99 ? b[0] + '+' : b[0] === b[1] ? String(b[0]) : b[0] + '–' + b[1]), moveBands: MOVE.map(b => b[1] > 99 ? b[0] + '+' : b[0] + '–' + b[1]), pts: {}, ot: {}, n: {}, move: {} };
for (const k of MARKS) {
  out.pts[k] = []; out.n[k] = [];
  for (let i = 0; i < BANDS.length; i++) {
    const x = rows.filter(r => bi(BANDS, r['m' + k]) === i);
    out.n[k].push(x.length);
    out.pts[k].push(x.length ? +mean(x.map(r => r['p' + k])).toFixed(2) : null);
  }
  out.ot[k] = OTB.map((_, i) => { const x = rows.filter(r => bi(OTB, r['m' + k]) === i); return x.length ? +(x.filter(r => r.ot).length / x.length).toFixed(4) : null; });
}
for (const k of [5, 4, 3]) {
  out.move[k] = MOVE.map((_, i) => {
    const x = rows.filter(r => bi(MOVE, r['m' + k]) === i);
    return { n: x.length, to2: MOVE.map((_, j) => x.length ? +(x.filter(r => bi(MOVE, r.m2) === j).length / x.length).toFixed(3) : null), left: x.length ? +mean(x.map(r => r['p' + k])).toFixed(2) : null };
  });
}
out.last2ByState = MOVE.map((_, j) => { const x = rows.filter(r => bi(MOVE, r.m2) === j); return x.length ? +mean(x.map(r => r.p2)).toFixed(2) : null; });
fs.writeFileSync(path.join(DATA, 'endgame.json'), JSON.stringify(out));
console.log('wrote data/endgame.json', rows.length, 'games');
