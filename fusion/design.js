// Finds the smallest tokamak that meets a goal, and asks how likely it is to
// work given what physicists are still unsure about.
import { DESIGN, analyse } from './tokamak.js';

export const GOALS = {
  reliable: { name: 'Most likely to work', about: 'the same power plant goals, at any size up to 30 m wide, made as likely as possible to work', want: r => [r.net / 50, 30 / r.width], assume: {}, aim: 'chance' },
  plant: { name: 'Power plant', about: 'at least 50 MW of electricity left over, making its own tritium fuel, with magnets that last 10 years at full power', want: r => [r.net / 50], assume: {} },
  science: { name: 'Net-energy experiment', about: 'fusion power at least 5 times the heating power, thin shield, no electricity', want: r => [r.Q / 5], assume: { blanket: 0.28 } },
};
export const keysFor = goal => Object.keys(DESIGN).filter(k => goal !== 'science' || !DESIGN[k].plantOnly);
export function validate(d, goal = 'plant') {
  const KEYS = keysFor(goal);
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('design must be a JSON object');
  const extra = Object.keys(d).filter(k => !KEYS.includes(k)); if (extra.length) throw new Error(`unknown value: ${extra.join(', ')}`);
  for (const k of KEYS) if (typeof d[k] !== 'number' || !(d[k] >= DESIGN[k].min && d[k] <= DESIGN[k].max)) throw new Error(`${k} must be a number from ${DESIGN[k].min} to ${DESIGN[k].max}`);
  if (d.a >= d.R) throw new Error('a must be smaller than R');
  return Object.fromEntries(KEYS.map(k => [k, d[k]]));
}
export function grade(d, goal, assume = {}, limits = {}) {
  const g = GOALS[goal], r = analyse(d, { ...g.assume, ...assume }, limits);
  const short = g.want(r).reduce((s, x) => s + Math.max(0, 1 - x), 0), over = r.checks.reduce((s, c) => s + Math.max(0, c.use - 1), 0);
  return { ...r, meets: short === 0, works: short === 0 && over === 0, miss: Math.min(50, short + over) };
}
// Safety margin: pretend each unknown turns out worse than expected by this many
// standard deviations. A design with no margin works only if everything goes right.
export const NO_MARGIN = { H: 0, fuel: 0, Zeff: 0, pressure: 0, exhaust: 0, neutrons: 0 };
const worse = m => [{ H: Math.exp(-0.15 * m.H), dilution: 0.85 - 0.05 * m.fuel, Zeff: 1.5 + 0.2 * m.Zeff, fluence: 3e18 * Math.exp(-0.5 * m.neutrons), tritiumLosses: 0.95 - 0.02 * Math.min(1.3, m.neutrons) }, { betaN: 2.8 - 0.2 * m.pressure, exhaust: 200 * Math.exp(-0.2 * m.exhaust) }];
// Smaller is better, but only among designs that work.
const cost = (d, goal, margin) => { const g = grade(d, goal, ...worse(margin)); return g.works ? (Number.isFinite(g.width) ? g.width : 1e3) : 1e3 * (1 + g.miss); };

// Differential evolution: keep a crowd of designs, and move each toward combinations of others.
export class Shrink {
  constructor(goal, q, { start, size = 40, margin = NO_MARGIN } = {}) {
    this.goal = goal; this.margin = margin; this.q = q; this.tries = 0;
    this.crowd = Array.from({ length: size }, (_, i) => { const d = {}; for (const k of keysFor(goal)) { const l = DESIGN[k]; d[k] = i === 0 && start ? start[k] : q(l.min, l.max); } if (d.a > 0.6 * d.R) d.a = 0.3 * d.R; return { d, c: cost(d, goal, margin) }; });
  }
  step() {
    const { q, crowd, goal, margin } = this, at = () => crowd[Math.floor(q() * crowd.length)].d;
    for (let i = 0; i < crowd.length; i++) {
      const A = at(), B = at(), best = this.best, me = crowd[i].d, f = q(0.4, 0.9), next = {};
      for (const k of keysFor(goal)) { const l = DESIGN[k], v = q() < 0.85 ? me[k] + 0.5 * (best[k] - me[k]) * (q() < 0.5 ? 1 : 0) + f * (A[k] - B[k]) : me[k]; next[k] = Math.min(l.max, Math.max(l.min, v)); }
      if (next.a >= next.R) continue;
      const c = cost(next, goal, margin); this.tries++; if (c <= crowd[i].c) crowd[i] = { d: next, c };
    }
    return this.best;
  }
  get best() { return this.crowd.reduce((a, b) => b.c < a.c ? b : a).d; }
}

// The hardware is fixed, but operators can choose temperature, density and
// current. Find the setting that stays furthest from every limit, if any works.
export function operate(d, goal, assume = {}, limits = {}, quick = false) {
  let best = null;
  // Some failures are built into the hardware, so no operating point can fix them.
  const set = grade({ ...d, I: d.I * 0.9 }, goal, assume, limits).checks; if (set.some(c => !c.ok && ['magnet', 'room', 'tritium', 'shape'].includes(c.id))) return null;
  for (let t = 0.6; t <= 1.7; t += quick ? 0.1 : 0.05) for (const n of quick ? [1, 0.85, 1.15, 0.7] : [1, 0.9, 1.1, 0.8, 1.2, 0.7, 0.6]) for (const s of [1, 0.9]) {
    const point = { ...d, T: d.T * t, fG: d.fG * n, I: d.I * s }; if (point.T > 30) continue;
    const r = grade(point, goal, assume, limits); if (!r.works) continue;
    if (quick) return { point, ...r };
    const edge = Math.max(...r.checks.map(c => c.use)); if (!best || edge < best.edge) best = { point, edge, ...r };
  }
  return best;
}
// Physicists do not agree on which of these fits is right, so each world picks one.
const FITS = ['IPB98', 'ITPA20', 'ITPA20-IL'];
// The same machine in many possible worlds: how often can it be made to work?
export function chance(d, goal, q, worlds = 200) {
  const bell = () => Math.sqrt(-2 * Math.log(1 - q())) * Math.cos(2 * Math.PI * q()); let good = 0;
  for (let i = 0; i < worlds; i++) {
    const assume = { H: Math.exp(0.15 * bell()), peakT: 2.2 + 0.2 * bell(), dilution: Math.min(0.98, 0.85 + 0.05 * bell()), Zeff: 1.5 + 0.2 * Math.abs(bell()), fluence: 3e18 * Math.exp(0.5 * bell()), tritiumLosses: 0.95 + 0.02 * bell(),
      scaling: FITS[Math.min(2, Math.floor(q() * 3))], radShare: Math.min(1, q(0, 1.25)), tungsten: 1.5e-5 * Math.exp(0.7 * bell()) };
    const limits = { betaN: 2.8 + 0.2 * bell(), exhaust: 200 * Math.exp(0.2 * bell()) };
    if (operate(d, goal, assume, limits, true)) good++;
  }
  return good / worlds;
}

// One full attempt: pick margins, find the smallest design that respects them,
// then trim or grow the margins until the design is just reliable enough.
export const SURE = 0.8;
export function invent(goal, q, { steps = 350, rounds = 6 } = {}) {
  const mix = Object.fromEntries(Object.keys(NO_MARGIN).map(k => [k, q(0, 1)])), top = Math.max(...Object.values(mix)); mix.H = Math.max(mix.H, 0.6 * top); mix.neutrons = Math.max(mix.neutrons, 0.6 * top);
  let lo = 0, hi = 3, found = null;
  for (let r = 0; r < rounds; r++) {
    const m = (lo + hi) / 2, margin = Object.fromEntries(Object.entries(mix).map(([k, v]) => [k, v * m])), s = new Shrink(goal, q, { margin, start: found?.design });
    for (let i = 0; i < steps; i++) s.step();
    const design = Object.fromEntries(Object.entries(s.best).map(([k, v]) => [k, Number(v.toPrecision(4))]));
    const p = chance(design, goal, q, 150);
    if (p >= SURE + 0.02 && operate(design, goal, {}, {}, true)) { const width = grade(design, goal).width; if (!found || width < found.width) found = { design, width, chance: p }; hi = m; } else lo = m;
  }
  return found;
}
// Polish a design: nudge it at random and keep a nudge if the design stays
// reliable enough and gets narrower (or, while it is unreliable, more reliable).
export function polish(design, goal, q, { tries = 250, worlds = 150 } = {}) {
  const seed = Math.floor(q() * 1e9), keys = keysFor(goal), dice = () => { let a = seed; return (lo = 0, hi = 1) => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return lo + (hi - lo) * (((t ^ t >>> 14) >>> 0) / 4294967296); }; };
  const rate = d => { const width = grade(d, goal).width, p = Number.isFinite(width) ? chance(d, goal, dice(), worlds) : 0; return { d, width, p, score: GOALS[goal].aim === 'chance' ? 1000 * (1 - p) + width * 0.01 : p >= SURE + 0.06 ? width : 1000 * (2 - p) }; };
  let best = rate(design), size = 0.06;
  for (let i = 0; i < tries; i++) {
    const d = { ...best.d }; for (const k of keys) if (q() < 0.45) d[k] = Number(Math.min(DESIGN[k].max, Math.max(DESIGN[k].min, d[k] * Math.exp(size * q(-1, 1)))).toPrecision(4));
    if (d.a >= d.R || (GOALS[goal].aim !== 'chance' && best.score < 1000 && !(grade(d, goal).width < best.width))) continue;
    const r = rate(d); if (r.score < best.score) { best = r; size = Math.min(0.12, size * 1.15); } else size = Math.max(0.008, size * 0.98);
  }
  const enough = GOALS[goal].aim === 'chance' ? best.p > 0 : best.p >= SURE + 0.06;
  return enough && operate(best.d, goal, {}, {}, true) ? { design: best.d, width: best.width, chance: best.p } : null;
}
// The exam: many fresh possible worlds. Smaller wins, if it is reliable enough.
export function judge(best, next, goal, q, worlds = 1200) {
  let d; try { d = validate(next, goal); } catch (e) { return { ok: false, reason: e.message }; }
  if (!operate(d, goal, {}, {}, true)) return { ok: false, reason: 'does not work even when everything goes as expected' };
  // If the physics has changed so that the current best no longer passes, any reliable design may replace it.
  if (GOALS[goal].aim === 'chance') { // here the most reliable design wins, whatever its size
    if (!operate(d, goal, {}, {}, true)) return { ok: false, reason: 'does not work even when everything goes as expected' };
    const p = chance(d, goal, q, worlds), old = best && operate(best, goal, {}, {}, true) ? chance(best, goal, q, worlds) : 0, width = grade(d, goal).width;
    return { ok: p > old + 0.015, reason: p > old + 0.015 ? 'more likely to work' : 'not clearly more likely to work', chance: p, width, old };
  }
  const holds = best && operate(best, goal, {}, {}, true) && chance(best, goal, q, 400) >= SURE - 0.05;
  const p = chance(d, goal, q, worlds), width = grade(d, goal).width, old = holds ? grade(best, goal).width : Infinity;
  const reason = p < SURE ? `works in only ${(p * 100).toFixed(0)}% of cases; ${SURE * 100}% is needed` : width > old * 0.998 ? 'reliable, but not smaller than the current best' : 'smaller and reliable enough';
  return { ok: p >= SURE && width <= old * 0.998, reason, chance: p, width, old };
}
