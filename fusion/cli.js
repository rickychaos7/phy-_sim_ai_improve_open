#!/usr/bin/env node
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { analyse, MACHINES } from './tokamak.js';
import { GOALS, operate, invent, polish, judge, validate, chance } from './design.js';
import { rng } from '../reality/tests.js';

const [cmd, ...args] = process.argv.slice(2), here = f => new URL(f, import.meta.url), q = rng(randomInt(2 ** 31));
const load = p => { const j = JSON.parse(readFileSync(p, 'utf8')), extra = Object.keys(j).filter(k => !(k in GOALS)); if (extra.length) throw new Error(`unknown goal: ${extra.join(', ')}`); return Object.fromEntries(Object.entries(j).map(([g, d]) => [g, validate(d, g)])); };
const describe = (d, g) => { const r = operate(d, g); if (!r) return `${GOALS[g].name}: does not work`; return `${GOALS[g].name}: ${r.width.toFixed(2)} m wide, ${r.fusion.toFixed(0)} MW fusion, Q ${r.Q.toFixed(1)}, ${r.net.toFixed(0)} MW net electricity, works in ${(chance(d, g, q, 600) * 100).toFixed(0)}% of cases\n  stress test, pessimistic metal-wall fit: ${operate(d, g, { scaling: 'high-Z' }) ? 'still works' : 'fails'}\n  ${JSON.stringify(d)}`; };

if (cmd === 'check') {
  for (const [name, m] of Object.entries(MACHINES)) { const r = analyse(m.design, m.assume); console.log(`${name} (${m.source})`); for (const [k, v] of Object.entries(m.real)) console.log(`  ${k.padEnd(8)} model ${r[k].toPrecision(3).padStart(6)}   published ${v}`); }
} else if (cmd === 'show') {
  for (const [g, d] of Object.entries(load(here('champion.json')))) console.log(describe(d, g));
} else if (cmd === 'improve') {
  const i = args.indexOf('--minutes'), end = Date.now() + (i < 0 ? 5 : Number(args[i + 1])) * 60000;
  let best = {}; try { best = load(here('champion.json')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  for (let n = 0; Date.now() < end; n++) {
    const g = Object.keys(GOALS)[n % Object.keys(GOALS).length], fresh = !best[g] || q() < 0.25, idea = fresh ? invent(g, q)?.design ?? null : best[g], found = idea && polish(idea, g, q); if (!found) continue;
    const r = judge(best[g], found.design, g, q); if (!r.ok) continue;
    best[g] = found.design; writeFileSync(here('champion.json'), JSON.stringify(best, null, 2) + '\n');
    appendFileSync(here('history.jsonl'), JSON.stringify({ time: new Date().toISOString(), goal: g, width: Number(r.width.toFixed(3)), chance: r.chance, design: found.design }) + '\n');
    console.log(`kept ${describe(found.design, g)}`);
  }
} else if (cmd === 'judge') {
  let a, b; try { a = load(args[0]); b = load(args[1]); } catch (e) { console.log(`REJECTED: ${e.message}`); process.exit(1); }
  let changed = 0, bad = 0;
  for (const g of Object.keys(GOALS)) { if (!b[g]) { console.log(`REJECTED: ${g} is missing`); bad++; continue; } if (JSON.stringify(a[g]) === JSON.stringify(b[g])) continue; changed++; const r = judge(a[g], b[g], g, q, 3000); console.log(`${r.ok ? 'ACCEPTED' : 'REJECTED'} ${GOALS[g].name}: ${r.reason}${r.width ? ` (${r.width.toFixed(2)} m, ${(r.chance * 100).toFixed(0)}%)` : ''}`); if (!r.ok) bad++; }
  process.exit(bad ? 1 : 0);
} else console.log('node fusion/cli.js check | show | improve [--minutes 5] | judge current.json proposed.json');
