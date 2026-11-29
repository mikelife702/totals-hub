// Late-game free throws, fouls and score state from ESPN play-by-play (college, regulation only).
// Saves data/<season>-late.json: { fields, games: { id: { teamId: [ ...FIELDS ] } } }
// Windows: last 5:00 (game second >= 2100) and last 4:00 (>= 2160) of the 2nd half.
// scoreAt5 / scoreAt4 = the team's score with 5:00 / 4:00 left. fouls = fouls the team COMMITTED.
// Run: node scripts/pull-late.mjs ncaa2025
import fs from 'node:fs';
export const FIELDS = ['fta5', 'ftm5', 'pts5', 'fouls5', 'fta4', 'ftm4', 'pts4', 'fouls4', 'scoreAt5', 'scoreAt4', 'fta2', 'pts2', 'fouls2', 'fga10', 'fgm10', 'tpa10', 'tpm10', 'pts10', 'fta10', 'fga5', 'fgm5', 'tpa5', 'tpm5', 'scoreAt10', 'fgaPre', 'fgmPre', 'tpaPre', 'tpmPre', 'stl1', 'stl2', 'tov1', 'tov2'];
export function late(s) {
  const comp = s.header && s.header.competitions && s.header.competitions[0];
  const cs = (comp && comp.competitors) || [];
  const ids = cs.map(c => c.id);
  const plays = s.plays || [];
  if (ids.length !== 2 || plays.length < 150) return null;
  const homeId = (cs.find(c => c.homeAway === 'home') || cs[0]).id;
  const rec = {}; for (const id of ids) rec[id] = FIELDS.map(() => 0);
  const secOf = (per, clk) => { const [m, sec] = String(clk).split(':').map(Number); const left = m * 60 + (sec || 0); return per <= 2 ? (per - 1) * 1200 + (1200 - left) : 99999; };
  let at5 = [0, 0], at4 = [0, 0], at10 = [0, 0];
  for (const p of plays) {
    const per = p.period && p.period.number; if (!per || !p.clock) continue;
    if (per > 2) break;
    const t = secOf(per, p.clock.displayValue);
    const hs = Number(p.homeScore), as = Number(p.awayScore);
    if (Number.isFinite(hs) && Number.isFinite(as)) { if (t < 2100) at5 = [hs, as]; if (t < 2160) at4 = [hs, as]; if (t < 1800) at10 = [hs, as]; }
    const team = p.team && p.team.id; if (!team || !rec[team]) continue;
    const tt = (p.type && p.type.text) || ''; const txt = (p.text || '').toLowerCase();
    const r = rec[team];
    const isFT = /FreeThrow/.test(tt) || txt.includes('free throw');
    const isFoul = /Foul/i.test(tt) || /\bfoul on\b/.test(txt);
    const pts = p.scoringPlay ? Number(p.scoreValue || 0) : 0;
    if (t >= 2100) { if (isFT) { r[0]++; if (p.scoringPlay) r[1]++; } r[2] += pts; if (isFoul && !isFT) r[3]++; }
    if (t >= 2160) { if (isFT) { r[4]++; if (p.scoringPlay) r[5]++; } r[6] += pts; if (isFoul && !isFT) r[7]++; }
    if (t >= 2280) { if (isFT) r[10]++; r[11] += pts; if (isFoul && !isFT) r[12]++; }
    const isShot = !isFT && (p.shootingPlay === true || /\b(made|missed)\b/.test(txt)) && !/free throw/.test(txt);
    const is3 = isShot && (/three point/.test(txt) || (p.scoringPlay && Number(p.scoreValue) === 3));
    const made = isShot && !!p.scoringPlay;
    if (isShot) { const o = t >= 1800 ? 13 : 24; r[o]++; if (made) r[o + 1]++; if (is3) { r[o + 2]++; if (made) r[o + 3]++; } if (t >= 2100) { r[19]++; if (made) r[20]++; if (is3) { r[21]++; if (made) r[22]++; } } }
    if (t >= 1800) { r[17] += pts; if (isFT) r[18]++; }
    const h2 = t >= 1200 ? 1 : 0; if (/^steal/i.test(tt)) r[28 + h2]++; if (/turnover/i.test(tt)) r[30 + h2]++;
  }
  for (const id of ids) { const h = id === homeId; rec[id][8] = h ? at5[0] : at5[1]; rec[id][9] = h ? at4[0] : at4[1]; rec[id][23] = h ? at10[0] : at10[1]; }
  return rec;
}
if (process.argv[1] && process.argv[1].endsWith('pull-late.mjs')) {
  const season = process.argv[2] || 'ncaa2025';
  const BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function getJSON(url, tries = 4) { for (let i = 0; i < tries; i++) { try { const r = await fetch(url, { headers: { 'User-Agent': 'totals-hub-late/1.0' } }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch (e) { } await sleep(800 * (i + 1)); } return null; }
  async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { await fn(items[k]); } catch (e) { } } })); }
  const games = Object.values(JSON.parse(fs.readFileSync('data/' + season + '-games.json', 'utf8')).games);
  const outFile = 'data/' + season + '-late.json';
  const out = fs.existsSync(outFile) && !process.env.FORCE ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : { fields: FIELDS, games: {} };
  const todo = games.filter(g => !(g.id in out.games));
  console.log(season, 'games', games.length, 'to pull', todo.length);
  let done = 0;
  await pool(todo, 6, async g => {
    const s = await getJSON(BASE + g.id); if (!s) return;
    out.games[g.id] = late(s);
    if (++done % 500 === 0) { fs.writeFileSync(outFile, JSON.stringify(out)); console.log('pulled', done); }
  });
  fs.writeFileSync(outFile, JSON.stringify(out));
  console.log('saved', Object.keys(out.games).length);
}
