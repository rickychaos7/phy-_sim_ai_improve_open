// A tiny, safe maths language. Contributors (and their AIs) submit formulas as
// text; we parse them ourselves and never eval() anything, so a submission
// cannot run code on anyone's computer.
const FUNCS = {
  sqrt: x => Math.sqrt(Math.max(0, x)), exp: x => Math.exp(Math.min(50, x)),
  log: x => Math.log(Math.max(1e-12, x)), min: Math.min, max: Math.max,
};
const ARITY = { sqrt: 1, exp: 1, log: 1, min: 2, max: 2 };
export const MAX_NODES = 80;

export function parse(src, vars = ['Re']) {
  if (typeof src !== 'string' || src.length > 900) throw new Error('formula must be text under 900 characters');
  const tokens = src.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?|[A-Za-z]+|[-+*/^(),]|\S/gi) || [];
  let i = 0, nodes = 0;
  const node = n => { if (++nodes > MAX_NODES) throw new Error(`formula is over ${MAX_NODES} parts`); return n; };
  const eat = t => { if (tokens[i] !== t) throw new Error(`expected "${t}" but found "${tokens[i] ?? 'the end'}"`); i++; };
  const sum = () => { let a = product(); while (tokens[i] === '+' || tokens[i] === '-') { const op = tokens[i++]; a = node({ op, a, b: product() }); } return a; };
  const product = () => { let a = unary(); while (tokens[i] === '*' || tokens[i] === '/') { const op = tokens[i++]; a = node({ op, a, b: unary() }); } return a; };
  const unary = () => { if (tokens[i] === '-') { i++; const b = unary(); return 'num' in b ? { num: -b.num } : node({ op: '-', a: { num: 0 }, b }); } return power(); };
  const power = () => { const a = atom(); if (tokens[i] === '^') { i++; return node({ op: '^', a, b: unary() }); } return a; };
  const atom = () => {
    const t = tokens[i++];
    if (t === '(') { const a = sum(); eat(')'); return a; }
    if (t !== undefined && /^[\d.]/.test(t)) return node({ num: Number(t) });
    if (vars.includes(t)) return node({ var: t });
    if (Object.hasOwn(FUNCS, t ?? '')) {
      eat('('); const args = [sum()];
      while (tokens[i] === ',') { i++; args.push(sum()); }
      eat(')');
      if (args.length !== ARITY[t]) throw new Error(`${t} takes ${ARITY[t]} value(s)`);
      return node({ fn: t, args });
    }
    throw new Error(`"${t ?? 'the end'}" is not allowed in a formula`);
  };
  const tree = sum();
  if (i !== tokens.length) throw new Error(`unexpected "${tokens[i]}"`);
  return tree;
}

export function compile(tree) {
  if ('num' in tree) { const n = tree.num; return () => n; }
  if ('var' in tree) { const v = tree.var; return s => s[v]; }
  if (tree.fn) { const f = FUNCS[tree.fn], a = tree.args.map(compile); return a.length === 1 ? s => f(a[0](s)) : s => f(a[0](s), a[1](s)); }
  const a = compile(tree.a), b = compile(tree.b);
  switch (tree.op) {
    case '+': return s => a(s) + b(s);
    case '-': return s => a(s) - b(s);
    case '*': return s => a(s) * b(s);
    case '/': return s => { const d = b(s); return a(s) / (Math.abs(d) < 1e-12 ? 1e-12 : d); };
    case '^': return s => Math.pow(Math.max(0, a(s)), b(s));
  }
}

export function print(t) {
  if ('num' in t) return t.num < 0 ? `(-${-t.num})` : String(Number(t.num.toPrecision(4)));
  if ('var' in t) return t.var;
  if (t.fn) return `${t.fn}(${t.args.map(print).join(', ')})`;
  return `(${print(t.a)} ${t.op} ${print(t.b)})`;
}
export const pretty = t => print(t).replace(/^\((.*)\)$/, (m, x) => { let d = 0; for (const c of x) { if (c === '(') d++; if (c === ')' && --d < 0) return m; } return x; });

export const count = t => 1 + (t.args ? t.args.reduce((a, x) => a + count(x), 0) : 0) + (t.op ? count(t.a) + count(t.b) : 0);
// Fold parts that are just numbers, and drop + 0 and * 1.
export function simplify(t) {
  if ('num' in t || 'var' in t) return t;
  const s = t.fn ? { fn: t.fn, args: t.args.map(simplify) } : { op: t.op, a: simplify(t.a), b: simplify(t.b) };
  if ((s.args ?? [s.a, s.b]).every(x => 'num' in x)) { const v = compile(s)({}); return Number.isFinite(v) ? { num: v } : s; }
  const is = (x, n) => x?.num === n;
  if (s.op === '+' && is(s.a, 0)) return s.b;
  if ((s.op === '+' || s.op === '-') && is(s.b, 0)) return s.a;
  if (s.op === '*' && is(s.a, 1)) return s.b;
  if ((s.op === '*' || s.op === '/' || s.op === '^') && is(s.b, 1)) return s.a;
  return s;
}
