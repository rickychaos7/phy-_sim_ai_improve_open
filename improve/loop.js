// The self-improvement search. No AI required.
//
// Three ideas from recent work on automatic equation discovery (LLM-SR,
// FunSearch, EvoMO-SR): keep several separate "islands" so that one early idea
// does not crowd out the rest, tune a formula's numbers separately from its
// shape, and prefer simple formulas.
import { LIMITS, LAWS, validate, cost } from '../engine/model.js';
import { parse, pretty, count, simplify } from '../engine/formula.js';
import { average, TESTS } from '../reality/tests.js';

// Tiny penalties, so the faster engine and the simpler formula win ties.
const tree = (m, law) => parse(m[law], LAWS[law].vars);
const size = m => Object.keys(LAWS).reduce((a, k) => a + count(tree(m, k)), 0);
export const fitness = (score, m) => score - cost(m) * 0.01 - size(m) * 0.01;

const pick = (q, a) => a[Math.min(a.length - 1, Math.floor(q() * a.length))];
const NUM = 'num', tidy = x => Number(x.toPrecision(4));
function randomTree(q, vars, depth) {
  if (depth <= 0 || q() < 0.25) return q() < 0.4 ? { var: pick(q, vars) } : { num: tidy(Math.exp(q(-4, 4))) };
  const k = q(), next = () => randomTree(q, vars, depth - 1);
  if (k < 0.15) return { fn: pick(q, ['max', 'min']), args: [next(), next()] };
  if (k < 0.25) return { fn: pick(q, ['sqrt', 'exp', 'log']), args: [next()] };
  return { op: pick(q, ['+', '+', '*', '/', '/', '-']), a: next(), b: next() };
}
const power = (q, vars) => ({ op: '*', a: { num: tidy(Math.exp(q(-4, 5))) }, b: { op: '^', a: { var: pick(q, vars) }, b: { num: tidy(q(-1.5, 1)) } } });
// A smooth step from 0 to 1 at a random place, for laws that switch behaviour.
const step = (q, vars) => ({ op: '/', a: { num: 1 }, b: { op: '+', a: { num: 1 }, b: { op: '^', a: { op: '/', a: { var: pick(q, vars) }, b: { num: tidy(Math.exp(q(-2, 14))) } }, b: { num: pick(q, [-8, -4, -2, 2, 4, 8]) } } } });
function slots(t, out = [], put = null) {
  out.push({ t, put });
  if (t.args) t.args.forEach((a, i) => slots(a, out, v => { t.args[i] = v; }));
  if (t.op) { slots(t.a, out, v => { t.a = v; }); slots(t.b, out, v => { t.b = v; }); }
  return out;
}
const numbers = t => slots(t).map(s => s.t).filter(x => NUM in x);

export function mutate(model, q, law = q() < 0.2 ? null : pick(q, Object.keys(LAWS))) {
  const m = structuredClone(model);
  if (!law) {
    const k = pick(q, Object.keys(LIMITS)), l = LIMITS[k];
    m[k] = l.int ? m[k] + pick(q, [-2, -1, 1, 2]) : tidy(m[k] * Math.exp(q(-0.7, 0.7)));
    m[k] = Math.min(l.max, Math.max(l.min, m[k]));
    return m;
  }
  const { vars } = LAWS[law]; let t = tree(m, law); const nums = numbers(t), kind = q();
  if (kind < 0.35 && nums.length) { const n = pick(q, nums); n.num = tidy(n.num * Math.exp(q(-1, 1) * q() ** 2)) || 0.1; }
  else if (kind < 0.55) { const s = pick(q, slots(t)), v = randomTree(q, vars, 2); if (s.put) s.put(v); else t = v; }
  else if (kind < 0.65) t = { op: '+', a: t, b: power(q, vars) };
  else if (kind < 0.72) t = { op: '*', a: t, b: power(q, vars) };
  else if (kind < 0.82) t = { op: '*', a: t, b: step(q, vars) };
  else if (kind < 0.92) t = { op: pick(q, ['+', '+', '*']), a: t, b: randomTree(q, vars, 2) };
  else { const s = pick(q, slots(t)); if (s.put) s.put({ num: 1 }); }
  m[law] = pretty(simplify(t));
  return m;
}

// Which tests can a change have touched? The rest give identical results.
export function affected(a, b) {
  if (Object.keys(LIMITS).some(k => a[k] !== b[k])) return TESTS;
  const laws = Object.keys(LAWS).filter(k => a[k] !== b[k]);
  return TESTS.filter(t => t.uses?.some(u => laws.includes(u)));
}

// Scores repeat exactly for the same seeds, so remember recent ones.
const memo = new Map();
function scoreOf(R, m, seeds, tests) {
  const key = JSON.stringify([m, seeds, tests.map(t => t.id)]);
  if (!memo.has(key)) { if (memo.size > 500) memo.clear(); memo.set(key, average(R, m, seeds, tests).score); }
  return memo.get(key);
}

// How much better is `next` than `best` on these situations?
function gain(R, best, next, seeds) {
  const tests = affected(best, next);
  if (!tests.length) return 0;
  const a = scoreOf(R, best, seeds, tests), b = scoreOf(R, next, seeds, tests);
  return (b - a) * tests.length / TESTS.length + fitness(0, next) - fitness(0, best);
}

// Nudge each number in one formula up and down, keeping whatever helps.
export function tune(R, model, law, seeds, rounds = 2) {
  let best = model, now = 0, size = 0.25;
  for (let r = 0; r < rounds; r++, size *= 0.35) {
    for (let i = 0; i < numbers(tree(best, law)).length; i++) for (const f of [1 + size, 1 / (1 + size)]) {
      const t = tree(best, law), n = numbers(t)[i]; if (!n) break;
      n.num = tidy(n.num * f); let next;
      try { next = validate({ ...best, [law]: pretty(t) }); } catch { continue; }
      const g = gain(R, model, next, seeds); if (g > now) { now = g; best = next; break; }
    }
  }
  return best;
}

// Some laws change suddenly. Scan for the place where multiplying by a smooth
// switch (on below it, or on above it) helps most.
export function scan(R, model, law, seeds, q) {
  const { vars, range: [lo, hi] } = LAWS[law], n = 10, ends = [], shift = q();
  for (let i = 0; i < n; i++) for (const e of [-6, 6]) {
    const at = tidy(lo * (hi / lo) ** ((i + shift) / n));
    const sw = { op: '/', a: { num: 1 }, b: { op: '+', a: { num: 1 }, b: { op: '^', a: { op: '/', a: { var: vars[0] }, b: { num: at } }, b: { num: e } } } };
    try { const next = validate({ ...model, [law]: pretty({ op: '*', a: tree(model, law), b: sw }) }); ends.push([gain(R, model, next, seeds), next]); } catch { /* too long */ }
  }
  return ends.sort((a, b) => b[0] - a[0])[0]?.[1] ?? model;
}

const MAX_DROP = 6;
// The exam: is `next` really better than `best`? Both face the same brand-new situations.
export function judge(R, best, next, seeds) {
  const a = average(R, best, seeds), b = average(R, next, seeds);
  const worse = b.results.filter((r, i) => r.points < a.results[i].points - MAX_DROP).map(r => r.name);
  const g = fitness(b.score, next) - fitness(a.score, best), ok = g > 0.02 && !worse.length;
  return { ok, gain: g, before: a, after: b, reason: ok ? 'better' : worse.length ? `made these worse: ${worse.join(', ')}` : 'not better overall' };
}
const fresh = (q, n) => Array.from({ length: n }, () => Math.floor(q() * 1e9));
export function attempt(R, best, next, q) {
  let m; try { m = validate(next); } catch (e) { return { ok: false, reason: e.message }; }
  const first = judge(R, best, m, fresh(q, 2));
  return { ...(first.ok ? judge(R, best, m, fresh(q, 8)) : first), model: m };
}

// Islands evolve apart. Every EPOCH steps each sends its best to the exam.
export class Search {
  constructor(R, best, q, { islands = 4, epoch = 60 } = {}) {
    this.R = R; this.best = best; this.q = q; this.epoch = epoch; this.tries = 0; this.exam = null;
    this.islands = Array.from({ length: islands }, () => ({ model: best })); this.renew();
  }
  renew() { this.seeds = fresh(this.q, 3); this.left = this.epoch; }
  // One small piece of work. Returns the exam result when there was one.
  step() {
    const { R, q } = this;
    if (this.exam) { // one island per call, so a web page stays responsive
      const isle = this.islands[this.exam.i++], done = this.exam.i >= this.islands.length;
      if (done) { this.exam = null; this.renew(); }
      if (JSON.stringify(isle.model) === JSON.stringify(this.best)) return null;
      const r = attempt(R, this.best, isle.model, q);
      if (r.ok) this.best = r.model; else if (q() < 0.5) isle.model = this.best; // some islands keep a losing idea
      return r;
    }
    const isle = pick(q, this.islands); this.tries++;
    if (--this.left <= 0) this.exam = { i: 0 };
    const law = q() < 0.12 ? null : pick(q, Object.keys(LAWS));
    if (law && q() < 0.04) {
      const next = tune(R, scan(R, isle.model, law, this.seeds, q), law, this.seeds, 3);
      if (gain(R, isle.model, next, this.seeds) > 0) isle.model = next;
      return null;
    }
    let next; try { next = validate(mutate(isle.model, q, law)); } catch { return null; }
    let g = gain(R, isle.model, next, this.seeds);
    // A new shape with poor numbers may still be a good idea: tune before judging it.
    if (law && g > -4 && q() < 0.4) { next = tune(R, next, law, this.seeds); g = gain(R, isle.model, next, this.seeds); }
    if (g > 0) isle.model = next;
    return null;
  }
}
