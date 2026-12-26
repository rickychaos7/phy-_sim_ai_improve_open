// Best chance of working for each magnet set, at several widths.
// Usage: node fusion/stellarator/search.js id1,id2 [30,40] [tries] [steel factor]
import { readFileSync } from 'node:fs';
import { search, chance } from './plant.js';
import { rng } from '../../reality/tests.js';
const sets = JSON.parse(readFileSync(new URL('magnets.json', import.meta.url)));
const [ids, widths = '30,40', tries = '400', steel] = process.argv.slice(2);
for (const id of ids.split(',')) for (const widest of widths.split(',').map(Number)) {
  const magnet = sets.find(m => m.id === id); let best = null;
  for (const seed of [1, 2, 3]) { const r = search(magnet, rng(seed), { widest, tries: Number(tries) }); if (!best || r.score < best.score) best = r; }
  if (best.p === 0 || best.width > widest) { console.log(JSON.stringify({ id, widest, chance: 0, width: Number(best.width.toFixed(2)), note: 'no design within this width passed' })); continue; }
  const p = chance(best.d, magnet, rng(3), 1000);
  const hard = steel ? chance(best.d, magnet, rng(3), 1000, Number(steel)) : undefined;
  console.log(JSON.stringify({ id, widest, chance: p, width: Number(best.width.toFixed(2)), design: best.d, ...(hard !== undefined && { chanceWithMoreSteel: hard }) }));
}
