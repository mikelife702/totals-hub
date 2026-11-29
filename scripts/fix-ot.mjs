// One-time / on-demand overtime backfill (Nov 29): node scripts/fix-ot.mjs ncaa2023 ncaa2024 ncaa2025 ncaa
// Marks overtime games in data/<season>-games.json from data/<season>-late.json (see applyOT in build-ratings.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { applyOT } from './build-ratings.mjs';
const DATA = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
for (const lg of process.argv.slice(2)) {
  const file = path.join(DATA, lg + '-games.json');
  if (!fs.existsSync(file)) { console.log(lg + ': no games file'); continue; }
  const store = JSON.parse(fs.readFileSync(file, 'utf8'));
  const n = applyOT(store, path.join(DATA, lg + '-late.json'));
  const all = Object.values(store.games), ot = all.filter(g => g.mins > 40).length, chk = all.filter(g => g.otChecked).length;
  fs.writeFileSync(file, JSON.stringify(store));
  console.log(lg + ': ' + n + ' newly marked, ' + ot + ' OT games of ' + all.length + ' (' + chk + ' checked)');
}
