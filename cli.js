#!/usr/bin/env node
import R from '@dimforge/rapier3d-compat';
import { readFileSync, writeFileSync, appendFileSync, renameSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { validate, cost, LAWS } from './engine/model.js';
import { average, rng } from './reality/tests.js';
import { PHYSICS, check } from './reality/physics.js';
import { Search, attempt, judge } from './improve/loop.js';
import { prompt, readModel, ask } from './improve/ai.js';

const [cmd, ...args] = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : Number(args[i + 1]); };
const CHAMPION = new URL('./model/champion.json', import.meta.url), LOG = new URL('./model/history.jsonl', import.meta.url);
const load = p => validate(JSON.parse(readFileSync(p, 'utf8')));
const save = m => { const tmp = new URL('./model/champion.tmp', import.meta.url); writeFileSync(tmp, JSON.stringify(m, null, 2) + '\n'); renameSync(tmp, CHAMPION); };
const fresh = n => Array.from({ length: n }, () => randomInt(1e9));
const table = r => r.results.map(x => `  ${x.name.padEnd(28)} error ${(x.error * 100).toFixed(3).padStart(8)}%   ${x.points.toFixed(1).padStart(5)} pts`).join('\n');

await R.init();
if (cmd === 'score') {
  const m = load(args[0] && !args[0].startsWith('--') ? args[0] : CHAMPION), r = average(R, m, fresh(10));
  console.log(`${table(r)}\n\nReality score ${r.score.toFixed(2)} / 100   (cost ${cost(m)})`);
} else if (cmd === 'improve') {
  const useAI = args.includes('--ai'), end = Date.now() + flag('minutes', 5) * 60000, q = rng(randomInt(2 ** 31));
  let best = load(CHAMPION), tries = 0, kept = 0; const failed = [], search = new Search(R, best, q);
  const stop = () => { console.log(`\nStopped after ${tries} tries, ${kept} kept.`); process.exit(0); };
  process.on('SIGINT', stop);
  console.log(`Improving with ${useAI ? 'your AI' : 'random search'}. Press Ctrl+C to stop; progress is saved as it goes.`);
  while (Date.now() < end) {
    let r, next, by = 'search';
    if (useAI) {
      tries++; by = process.env.AI_MODEL || 'local-model';
      try { next = readModel(await ask(prompt(best, average(R, best, fresh(3)), failed), process.env)); }
      catch (e) { console.log(`  AI: ${e.message}`); if (tries >= 3 && !failed.length && !kept) { console.log('Is the AI server running? See "Use your own AI" in the README.'); process.exit(1); } await new Promise(r => setTimeout(r, 3000)); continue; }
      r = attempt(R, best, next, q);
    } else { r = search.step(); tries = search.tries; }
    if (r?.ok) {
      best = r.model; kept++; save(best);
      appendFileSync(LOG, JSON.stringify({ time: new Date().toISOString(), by, score: Number(r.after.score.toFixed(3)), model: best }) + '\n');
      console.log(`  kept #${kept} after ${tries} tries: score ${r.after.score.toFixed(2)}\n${Object.keys(LAWS).map(k => `      ${k} = ${best[k]}`).join('\n')}`);
    } else if (useAI) { failed.push({ model: next, reason: r.reason }); console.log(`  rejected: ${r.reason}`); }
    await new Promise(r => setImmediate(r));
  }
  stop();
} else if (cmd === 'judge') {
  let next; try { next = load(args[1]); } catch (e) { console.log(`REJECTED: ${e.message}`); process.exit(1); }
  const r = judge(R, load(args[0]), next, fresh(24));
  console.log(`Before\n${table(r.before)}\n  score ${r.before.score.toFixed(2)}\n\nAfter\n${table(r.after)}\n  score ${r.after.score.toFixed(2)}\n\n${r.ok ? 'ACCEPTED' : 'REJECTED'}: ${r.reason}`);
  process.exit(r.ok ? 0 : 1);
} else if (cmd === 'physics') {
  const m = load(CHAMPION), show = v => Math.abs(v) >= 100 ? v.toFixed(0) : v.toPrecision(3); let bad = 0; const all = [];
  for (const one of PHYSICS) { const t = Date.now(), r = check(R, m, one); all.push(r); if (!(r.error <= r.limit)) bad++; const [a, b] = r.pairs.at(-1);
    console.log(`${r.error <= r.limit ? '  ok ' : ' FAIL'}  ${r.topic.padEnd(11)} ${r.name.padEnd(58)} ${(r.error * 100).toFixed(1).padStart(5)}% off   ${r.measured ? 'measured' : 'exact   '}   last: ${show(a)} against ${show(b)} ${r.unit}   ${Date.now() - t} ms${args.includes('--all') ? '\n' + r.pairs.map(p => `          ${p.map(show).join('  ')}`).join('\n') : ''}`); }
  if (args.includes('--save')) writeFileSync(new URL('./reality/results.json', import.meta.url), JSON.stringify(all.map(r => ({ ...r, pairs: r.pairs.map(p => p.map(v => Number(v.toPrecision(4)))), error: Number(r.error.toFixed(4)) })), null, 1) + '\n');
  process.exit(bad ? 1 : 0);
} else {
  console.log('node cli.js score [model.json]\nnode cli.js physics [--all] [--save]\nnode cli.js improve [--minutes 5] [--ai]\nnode cli.js judge current.json proposed.json');
}
