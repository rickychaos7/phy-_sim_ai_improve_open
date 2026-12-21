// A "model" is the part of the engine that improves: a handful of numbers and
// three formulas, stored as plain JSON.
import { parse } from './formula.js';

export const LIMITS = {
  substeps: { min: 1, max: 8, int: true, about: 'physics steps per 1/60 s frame' },
  solverIterations: { min: 1, max: 16, int: true, about: 'how hard contacts and joints are solved' },
  innerIterations: { min: 1, max: 4, int: true, about: 'extra passes inside each solver iteration' },
  contactFrequency: { min: 5, max: 120, about: 'contact stiffness; higher is harder' },
};
// Each formula is a law of nature the engine has to work out for itself. `range` is where the first input usually lies.
export const LAWS = {
  drag: { vars: ['Re'], range: [1, 1e6], start: '0', about: "a ball's air drag coefficient, from its Reynolds number Re (about 1 to 1,000,000)" },
  lift: { vars: ['S', 'Re'], range: [0.08, 0.3], start: '0', about: "a spinning ball's sideways lift coefficient, from its spin ratio S = radius * spin rate / speed (about 0.08 to 0.3) and Reynolds number Re" },
  steel: { vars: ['v'], range: [0.5, 4], start: '0.8', about: 'how much speed a steel ball keeps after hitting steel, 0 to 1, from its impact speed v in m/s (about 0.5 to 4)' },
};
export const MAX_COST = 96;
export const cost = m => m.substeps * (4 + m.solverIterations * m.innerIterations);

export function validate(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error('model must be a JSON object');
  const extra = Object.keys(m).filter(k => !(k in LIMITS) && !(k in LAWS));
  if (extra.length) throw new Error(`unknown setting: ${extra.join(', ')}`);
  const out = {};
  for (const [k, l] of Object.entries(LIMITS)) {
    const v = m[k];
    if (typeof v !== 'number' || !(v >= l.min && v <= l.max) || (l.int && !Number.isInteger(v))) throw new Error(`${k} must be ${l.int ? 'a whole number' : 'a number'} from ${l.min} to ${l.max}`);
    out[k] = v;
  }
  for (const [k, l] of Object.entries(LAWS)) {
    const text = m[k] ?? l.start;
    try { parse(text, l.vars); } catch (e) { throw new Error(`${k}: ${e.message}`); }
    out[k] = text;
  }
  if (cost(out) > MAX_COST) throw new Error(`too slow: cost ${cost(out)} is over the ${MAX_COST} budget`);
  return out;
}
