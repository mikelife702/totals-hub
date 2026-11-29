// Scoring-run timeline from ESPN play-by-play (college), for run / burst studies (Nov 29).
// Saves data/<season>-runs.json: { fmt, games: { id: { h: homeId, a: awayId, e: "sec side code;..." } } }
// side: h = home, a = away. code: 1/2/3 = points made (FT counted per make), x = missed field goal, t = turnover.
// sec = game second from tip (OT continues past 2400, 300 per period).
// Run: node scripts/pull-runs.mjs ncaa2025
import fs from 'node:fs';
export function runs(s) {
  const comp = s.header && s.header.competitions && s.header.competitions[0];
  const cs = (comp && comp.competitors) || [];
  const plays = s.plays || [];
  if (cs.length !== 2 || plays.length < 150) return null;
  const home = (cs.find(c => c.homeAway === 'home') || cs[0]).id, away = cs.find(c => c.id !== home).id;
  const secOf = (per, clk) => { const [m, sec] = String(clk).split(':').map(Number); const left = m * 60 + (sec || 0); return per <= 2 ? (per - 1) * 1200 + (1200 - left) : 2400 + (per - 3) * 300 + (300 - left); };
  const ev = [];
  for (const p of plays) {
    const per = p.period && p.period.number; if (!per || !p.clock) continue;
    const team = p.team && p.team.id; if (team !== home && team !== away) continue;
    const t = Math.max(0, Math.round(secOf(per, p.clock.displayValue))), side = team === home ? 'h' : 'a';
    const tt = (p.type && p.type.text) || '', txt = (p.text || '').toLowerCase();
    const isFT = /FreeThrow/.test(tt) || txt.includes('free throw');
    if (p.scoringPlay && Number(p.scoreValue) > 0) { ev.push(t + side + Number(p.scoreValue)); continue; }
    const isShot = !isFT && (p.shootingPlay === true || /\b(made|missed)\b/.test(txt));
    if (isShot) { ev.push(t + side + 'x'); continue; }
    if (/turnover/i.test(tt)) ev.push(t + side + 't');
  }
  return { h: home, a: away, e: ev.join(';') };
}
if (process.argv[1] && process.argv[1].endsWith('pull-runs.mjs')) {
  const season = process.argv[2] || 'ncaa2025';
  const BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=';
  async function getJSON(url, tries = 4) { for (let i = 0; i < tries; i++) { try { const r = await fetch(url, { headers: { 'User-Agent': 'totals-hub-runs/1.0' } }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch (e) { } await new Promise(r => setTimeout(r, 1500 * (i + 1))); } return null; }
  async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { await fn(items[k]); } catch (e) { } } })); }
  const games = Object.values(JSON.parse(fs.readFileSync('data/' + season + '-games.json', 'utf8')).games);
  const outFile = 'data/' + season + '-runs.json';
  const out = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : { fmt: 'sec+side(h/a)+code(1/2/3 made pts, x missed FG, t turnover)', games: {} };
  const todo = games.filter(g => !(g.id in out.games));
  console.log(season, 'games', games.length, 'to pull', todo.length);
  let done = 0;
  await pool(todo, 6, async g => { const s = await getJSON(BASE + g.id); if (!s) return; out.games[g.id] = runs(s); if (++done % 500 === 0) { fs.writeFileSync(outFile, JSON.stringify(out)); console.log('pulled', done); } });
  fs.writeFileSync(outFile, JSON.stringify(out));
  console.log('saved', Object.keys(out.games).length);
}
