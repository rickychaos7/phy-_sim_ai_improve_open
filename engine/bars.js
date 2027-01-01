// Bars, planks, cables and frames that bend, stretch, stay bent and break.
//
// A bar is a row of rigid pieces joined by elastic beams. Every step, one set of
// equations finds the speeds of all the pieces together (Newmark's average-
// acceleration method), so stiff steel stays calm at ordinary step sizes. Large
// bends are handled by measuring each beam in a frame that turns with it. Rapier
// then deals with whatever the pieces hit.
import { MATERIALS, hotSteel, expansion, stainlessStiffness } from './materials.js';

export const rotate = ([x, y, z, w], [a, b, c]) => { const p = 2 * (y * c - z * b), q = 2 * (z * a - x * c), r = 2 * (x * b - y * a); return [a + w * p + y * r - z * q, b + w * q + z * p - x * r, c + w * r + x * q - y * p]; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const arr = v => [v.x, v.y, v.z], obj = a => ({ x: a[0], y: a[1], z: a[2] });
const mulq = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const conj = q => [-q[0], -q[1], -q[2], q[3]];
export function frameQuat(x, y, z) { // rotation that carries the axes onto x, y, z
  const t = x[0] + y[1] + z[2]; let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; }
  const n = Math.hypot(...q); return q.map(v => v / n);
}
const turn = (q, w) => { const a = Math.hypot(...w), s = a > 1e-12 ? Math.sin(a / 2) / a : 0.5; return mulq([w[0] * s, w[1] * s, w[2] * s, Math.cos(a / 2)], q); };
const logq = q => { const s = Math.hypot(q[0], q[1], q[2]), f = q[3] < 0 ? -1 : 1, a = 2 * Math.atan2(s, q[3] * f); const k = s > 1e-12 ? f * a / s : 2; return [q[0] * k, q[1] * k, q[2] * k]; };

const g = new Float64Array(12);
export class Bars {
  constructor(sim) { this.sim = sim; this.links = []; this.bars = []; this.nodes = []; this.index = new Map(); this.dirty = true; }

  // A straight bar. ends: { a, b } may name a body to hold on to: { body, pin: true } lets it swivel.
  add({ from, to, width, height, material = 'steel', pieces = 10, up = [0, 1, 0], a, b, damping = 0.0005, friction = 0.5, mass }) {
    const m = MATERIALS[material], d = to.map((v, i) => v - from[i]), L = Math.hypot(...d), ex = unit(d), h = L / pieces;
    let ey = up.map((v, i) => v - dot(up, ex) * ex[i]); if (Math.hypot(...ey) < 1e-3) ey = Math.abs(ex[0]) < 0.9 ? cross(ex, [1, 0, 0]) : cross(ex, [0, 0, 1]); ey = unit(ey);
    const ez = cross(ex, ey), q = frameQuat(ex, ey, ez), bodies = [];
    for (let i = 0; i < pieces; i++) {
      const p = from.map((v, k) => v + ex[k] * h * (i + 0.5));
      const body = this.sim.add({ size: { x: h / 2, y: height / 2, z: width / 2 }, pos: obj(p), rot: { x: q[0], y: q[1], z: q[2], w: q[3] }, mass: (mass ?? m.density * width * height * L) / pieces, friction, bounce: 0.05, material });
      bodies.push(body);
    }
    const bar = { bodies, material, width, height, length: L, h, links: [] };
    const beam = { A: width * height, As: 5 / 6 * width * height, Iz: width * height ** 3 / 12, Iy: height * width ** 3 / 12, cy: height / 2, cz: width / 2, m, damping, bar, material };
    // torsion constant of a rectangle (Roark's formula)
    const [s, l] = [Math.min(width, height), Math.max(width, height)]; beam.J = l * s ** 3 * (1 / 3 - 0.21 * s / l * (1 - s ** 4 / (12 * l ** 4)));
    for (let i = 1; i < pieces; i++) this.link(bodies[i - 1], [0, 0, 0], bodies[i], [0, 0, 0], q, beam);
    const hold = (end, body, at, side) => { if (!end) return; const o = this.local(end.body, at); side ? this.link(body, [0, 0, 0], end.body, o, q, beam, end.pin && 'b') : this.link(end.body, o, body, [0, 0, 0], q, beam, end.pin && 'a'); };
    hold(a, bodies[0], from, false); hold(b, bodies[pieces - 1], to, true);
    this.bars.push(bar); this.dirty = true; return bar;
  }
  local(body, p) { const t = arr(body.translation()), r = body.rotation(); return rotate([-r.x, -r.y, -r.z, r.w], p.map((v, i) => v - t[i])); }
  link(a, oa, b, ob, q, beam, pin = null) {
    const ra = this.q(a), rb = this.q(b), pa = this.end(a, ra, oa), pb = this.end(b, rb, ob), L = Math.hypot(...pb.map((v, i) => v - pa[i]));
    const l = { ...beam, a, b, oa, ob, qa: mulq(conj(ra), q), qb: mulq(conj(rb), q), L, T0: this.temp(a, b), grow: 1, pin: pin || null, ta: [0, 0, 0], tb: [0, 0, 0], strain: 0, load: 0 };
    this.links.push(l); beam.bar.links.push(l); this.sim.ignore(a, b); // joined parts overlap when bent, so they must not collide
    this.dirty = true; return l;
  }
  q(body) { const r = body.rotation(); return [r.x, r.y, r.z, r.w]; }
  end(body, r, o) { const t = body.translation(), v = rotate(r, o); return [t.x + v[0], t.y + v[1], t.z + v[2]]; }
  forget(body) { this.links = this.links.filter(l => l.a !== body && l.b !== body); this.dirty = true; }

  order() { // number the moving bodies along the chains, so the equations stay narrow
    this.nodes = []; this.index = new Map(); const near = new Map();
    for (const l of this.links) for (const [x, y] of [[l.a, l.b], [l.b, l.a]]) if (!x.isFixed()) { if (!near.has(x.handle)) near.set(x.handle, { body: x, to: [] }); if (!y.isFixed()) near.get(x.handle).to.push(y); }
    const all = [...near.values()].sort((x, y) => x.to.length - y.to.length);
    for (const s of all) { const queue = [s.body]; while (queue.length) { const b = queue.shift(); if (this.index.has(b.handle)) continue; this.index.set(b.handle, this.nodes.length); this.nodes.push(b); near.get(b.handle).to.forEach(t => { if (!this.index.has(t.handle)) queue.push(t); }); } }
    // Gravity on these bodies is part of our own equations, so Rapier must not add it again.
    const held = new Set(this.nodes.map(b => b.handle)); for (const b of this.weightless ?? []) if (!held.has(b.handle) && this.sim.made.has(b.handle)) b.setGravityScale(1, true);
    this.nodes.forEach(b => b.setGravityScale(0, true)); this.weightless = this.nodes; this.sim.held = held;
    const n = this.nodes.length * 6; this.first = Int32Array.from({ length: n }, (_, i) => i - i % 6);
    for (const l of this.links) { const i = this.index.get(l.a.handle), j = this.index.get(l.b.handle); if (i === undefined || j === undefined) continue; const [lo, hi] = i < j ? [i, j] : [j, i]; for (let k = 0; k < 6; k++) this.first[hi * 6 + k] = Math.min(this.first[hi * 6 + k], lo * 6); }
    this.start = new Int32Array(n + 1); for (let i = 0; i < n; i++) this.start[i + 1] = this.start[i] + i - this.first[i] + 1;
    this.K = new Float64Array(this.start[n]); this.old = null; this.dirty = false;
  }
  made(bar) { for (const l of bar.links) l.T0 = this.temp(l.a, l.b); } // say a bar was made at its present temperature, so it starts unstrained
  temp(a, b) { const T = this.sim.heat?.at(a) ?? 20, U = this.sim.heat?.at(b) ?? T; return (T + U) / 2; }
  // Hot steel is softer and weaker (EN 1993-1-2), and every material with a known law gets longer when hot: the
  // beam's natural length follows its average temperature, measured from the temperature it was made at.
  stiff(l) {
    const T = this.sim.heat?.at(l.a) ?? 20, U = this.sim.heat?.at(l.b) ?? T, h = l.m.iron ? hotSteel(Math.max(T, U)) : l.material === 'stainless' ? { strength: 1, stiffness: stainlessStiffness((T + U) / 2) } : null; l.soft = h;
    l.grow = (1 + expansion(l.material, (T + U) / 2)) / (1 + expansion(l.material, l.T0 ?? 20)); return l.m.E * (h?.stiffness ?? 1);
  }

  // Pull of every beam on its two ends, for given places and turns. With K, also how fast it changes.
  pull(X, Q, F, K) {
    F.fill(0);
    for (const l of this.links) {
      const ia = this.index.get(l.a.handle), ib = this.index.get(l.b.handle), qa = ia === undefined ? this.q(l.a) : Q[ia], qb = ib === undefined ? this.q(l.b) : Q[ib];
      const xa = ia === undefined ? arr(l.a.translation()) : X[ia], xb = ib === undefined ? arr(l.b.translation()) : X[ib], ra = rotate(qa, l.oa), rb = rotate(qb, l.ob);
      const d = [0, 1, 2].map(i => xb[i] + rb[i] - xa[i] - ra[i]), len = Math.hypot(...d) || 1e-9, ex = d.map(v => v / len), fa = mulq(qa, l.qa), fb = mulq(qb, l.qb);
      const ya = rotate(fa, [0, 1, 0]), yb = rotate(fb, [0, 1, 0]); let ey = l.pin === 'a' ? yb : l.pin === 'b' ? ya : ya.map((v, i) => v + yb[i]);
      const s = dot(ey, ex); ey = unit(ey.map((v, i) => v - s * ex[i])); const ez = cross(ex, ey), e = conj(frameQuat(ex, ey, ez));
      let ta = logq(mulq(e, fa)).map((v, i) => v - l.ta[i]), tb = logq(mulq(e, fb)).map((v, i) => v - l.tb[i]);
      const Em = l.Em, G = Em / (2 * (1 + l.m.nu)), L = l.L * (l.grow ?? 1), N = Em * l.A * (len - L) / L, kz = Em * l.Iz / L, ky = Em * l.Iy / L, kt = G * l.J / L; // a pinned end swings freely but does not roll
      // Shear (Timoshenko): a beam also bends by its cross-sections sliding past each other, which matters when it is
      // short and thick. phi = 12 E I / (G As L^2), As = 5/6 of a rectangle's area (T. Haukaas, "Timoshenko Beam
      // Elements", UBC, eqs. 9 and 12). Only the part of the bend that carries a shear force softens: the [1,1] part
      // of the end moments by 1 / (1 + phi), a pinned beam by 1 / (1 + phi / 4). Pure bending, [1,-1], is unchanged.
      const pz = l.As ? 12 * l.Iz / (G * l.As * L * L) * Em : 0, py = l.As ? 12 * l.Iy / (G * l.As * L * L) * Em : 0, sz = 1 / (1 + pz), sy = 1 / (1 + py), qz = 1 / (1 + pz / 4), qy = 1 / (1 + py / 4); l.sh = [sz, sy, qz, qy];
      let za, zb, wa, wb; // bending moments at both ends; a pinned end carries none
      if (l.pin === 'a') { za = wa = 0; zb = 3 * qz * kz * tb[2]; wb = 3 * qy * ky * tb[1]; } else if (l.pin === 'b') { zb = wb = 0; za = 3 * qz * kz * ta[2]; wa = 3 * qy * ky * ta[1]; }
      else { const z = 3 * sz * (ta[2] + tb[2]), w = 3 * sy * (ta[1] + tb[1]); za = kz * (ta[2] - tb[2] + z); zb = kz * (tb[2] - ta[2] + z); wa = ky * (ta[1] - tb[1] + w); wb = ky * (tb[1] - ta[1] + w); }
      const T = kt * (tb[0] - ta[0]), Vy = (za + zb) / len, Vz = -(wa + wb) / len;
      Object.assign(l, { N, za, zb, wa, wb, T, ang: [ta, tb] });
      const f = [N * ex[0] - Vy * ey[0] - Vz * ez[0], N * ex[1] - Vy * ey[1] - Vz * ez[1], N * ex[2] - Vy * ey[2] - Vz * ez[2]];
      const ma = [0, 1, 2].map(i => T * ex[i] - wa * ey[i] - za * ez[i]), mb = [0, 1, 2].map(i => -T * ex[i] - wb * ey[i] - zb * ez[i]);
      const ca = cross(ra, f), cb = cross(rb, f);
      if (ia !== undefined) for (let i = 0; i < 3; i++) { F[ia * 6 + i] += f[i]; F[ia * 6 + 3 + i] += ma[i] + ca[i]; }
      if (ib !== undefined) for (let i = 0; i < 3; i++) { F[ib * 6 + i] -= f[i]; F[ib * 6 + 3 + i] += mb[i] - cb[i]; }
      if (!K) continue;
      // Stiffness as a sum of springs: each is a direction g in the 12 end movements and a stiffness.
      const spring = (k, va, wa, vb, wb) => { // v: movement of each end, w: its turning, plus its lever arm
        const la = cross(ra, va), lb = cross(rb, vb); for (let i = 0; i < 3; i++) { g[i] = va[i]; g[3 + i] = wa[i] + la[i]; g[6 + i] = vb[i]; g[9 + i] = wb[i] + lb[i]; }
        const at = [ia, ib];
        for (let p = 0; p < 12; p++) { const ip = at[p < 6 ? 0 : 1]; if (ip === undefined || !g[p]) continue; const row = ip * 6 + p % 6;
          for (let r = 0; r < 12; r++) { const ir = at[r < 6 ? 0 : 1]; if (ir === undefined || !g[r]) continue; const col = ir * 6 + r % 6; if (col > row) continue; const n = this.start[row] + col - this.first[row]; K[n] += k * g[p] * g[r]; } }
      };
      const O = [0, 0, 0], neg = a => a.map(v => -v), mul = (a, k) => a.map(v => v * k), al = Em * l.A / L; spring(al, neg(ex), O, ex, O);
      if (kt) spring(kt, O, neg(ex), O, ex);
      if (N > 0) { spring(N / len, neg(ey), O, ey, O); spring(N / len, neg(ez), O, ez, O); }
      for (const [k, side, axis, sg, s1, s2] of [[kz, ey, ez, 1, l.sh[0], l.sh[2]], [ky, ez, ey, -1, l.sh[1], l.sh[3]]]) { // chord turn = sideways movement / length
        const c = mul(side, sg / len), cn = neg(c);
        if (l.pin === 'a') spring(3 * s2 * k, c, O, cn, axis); else if (l.pin === 'b') spring(3 * s2 * k, c, axis, cn, O);
        else { spring(k, O, mul(axis, 1), O, neg(axis)); spring(3 * s1 * k, mul(c, 2), axis, mul(cn, 2), axis); } // 4,2,2,4 = [1,-1]+3[1,1]; shear softens only the [1,1] part
      }
    }
  }
  steps() { return this.links.length ? 8 : 0; } // big bends need short steps, whatever the model asks for
  before(dt) {
    if (this.dirty) this.order(); const n = this.nodes.length, N = n * 6; if (!n) return;
    const outside = new Float64Array(N); for (const [h, p] of this.sim.push3) if (this.index.has(h)) outside.set(p, this.index.get(h) * 6); this.sim.push3.clear();
    for (const l of this.links) l.Em = this.stiff(l);
    const { X: X0, Q: Q0 } = this.places(), v0 = new Float64Array(N), f0 = new Float64Array(N), f = new Float64Array(N), damp = Math.max(dt * 0.1, ...this.links.map(l => l.damping)), // with none at all, large swings slowly gain energy
      grav = this.sim.world.gravity, W = [grav.x, grav.y, grav.z];
    const M = this.nodes.map((b, i) => { const v = b.linvel(), w = b.angvel(); v0.set([v.x, v.y, v.z, w.x, w.y, w.z], i * 6); const t = this.sim.made.get(b.handle), z = t.size, k = t.mass / 3, q = Q0[i], P = [k * (z.y ** 2 + z.z ** 2), k * (z.x ** 2 + z.z ** 2), k * (z.x ** 2 + z.y ** 2)], ax = t.ball ? null : [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(e => rotate(q, e)), I = new Array(9).fill(0);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) I[r * 3 + c] = ax ? ax.reduce((s, e, j) => s + P[j] * e[r] * e[c], 0) : r === c ? 0.4 * t.mass * t.r * t.r : 0; return { m: t.mass, I }; });
    this.pull(X0, Q0, f0, null); const past = this.old ?? f0, v = v0.slice(); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) v[i * 6 + k] += W[k] * dt;
    const X = X0.map(x => x.slice()), Q = Q0.map(q => q.slice()), r = new Float64Array(N);
    for (let it = 0; it < 8; it++) {
      for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) X[i][k] = X0[i][k] + dt * v[i * 6 + k]; Q[i] = turn(Q0[i], [v[i * 6 + 3] * dt, v[i * 6 + 4] * dt, v[i * 6 + 5] * dt]); }
      this.K.fill(0); this.pull(X, Q, f, this.K);
      let big = 0; // damping follows how fast the bar deforms, not how fast it swings
      for (let i = 0; i < N; i++) r[i] = dt * (f[i] / 4 + f0[i] / 2 + past[i] / 4 + outside[i]) + damp * (f[i] - f0[i]);
      for (let i = 0; i < n; i++) { const { m, I } = M[i], o = i * 6; for (let k = 0; k < 3; k++) { r[o + k] -= m * (v[o + k] - v0[o + k] - W[k] * dt); let s = 0; for (let j = 0; j < 3; j++) s += I[k * 3 + j] * (v[o + 3 + j] - v0[o + 3 + j]); r[o + 3 + k] -= s; } }
      const q = dt * dt / 4 + damp * dt; for (let i = 0; i < this.K.length; i++) this.K[i] *= q;
      for (let i = 0; i < n; i++) { const { m, I } = M[i], o = i * 6; for (let k = 0; k < 3; k++) { this.K[this.start[o + k + 1] - 1] += m; for (let j = 0; j <= k; j++) this.K[this.start[o + 3 + k] + o + 3 + j - this.first[o + 3 + k]] += I[k * 3 + j]; } }
      const dv = this.solve(r); for (let i = 0; i < N; i++) { v[i] += dv[i]; big = Math.max(big, Math.abs(dv[i])); }
       if (big < 1e-7) break;
    }
    if (!v.every(Number.isFinite)) return;
    this.nodes.forEach((b, i) => { const o = i * 6; b.setLinvel({ x: v[o], y: v[o + 1], z: v[o + 2] }, true); b.setAngvel({ x: v[o + 3], y: v[o + 4], z: v[o + 5] }, true); });
    this.feel(Q); this.old = f0; this.guess = { nodes: this.nodes, X, Q, v, at: [] }; this.wear();
  }
  // A piece of a bar resists a knock with the help of its neighbours. For every piece in
  // contact, work out how heavy it really feels and show Rapier that, or stiff bars rattle apart.
  feel(Q) {
    this.felt = new Map(); const near = []; this.nodes.forEach((b, i) => { let hit = false; const c = b.collider(0); if (c) this.sim.world.contactPairsWith(c, () => { hit = true; }); if (hit) near.push(i); });
    const shown = this.shown ??= new Set(), put = (b, m, I) => { b.collider(0).setMassProperties(m, { x: 0, y: 0, z: 0 }, { x: I[0], y: I[1], z: I[2] }, { x: 0, y: 0, z: 0, w: 1 }); b.recomputeMassPropertiesFromColliders(); };
    for (const i of near) {
      const b = this.nodes[i], e = this.unit ??= new Float64Array(6), go = []; for (let k = 0; k < 6; k++) { e.fill(0); if (k < 3) e[k] = 1; else e.set(rotate(Q[i], [0, 1, 2].map(j => +(j === k - 3))), 3); go.push(this.give(e, i * 6)); }
      const m = 1 / Math.max(go[0], go[1], go[2]), I = [1 / go[3], 1 / go[4], 1 / go[5]]; put(b, m, I); this.felt.set(i, { m, I }); shown.add(b);
    }
    for (const b of shown) if (!near.includes(this.index.get(b.handle))) { shown.delete(b); const t = this.sim.made.get(b.handle); if (!t) continue; const z = t.size, k = t.mass / 3; put(b, t.mass, t.ball ? [1, 1, 1].map(() => 0.4 * t.mass * t.r * t.r) : [k * (z.y ** 2 + z.z ** 2), k * (z.x ** 2 + z.z ** 2), k * (z.x ** 2 + z.y ** 2)]); }
  }
  // Rapier stores places to about 7 digits, too coarse for stiff steel, so we keep our own
  // finer copy. After Rapier's step we take over any change it made by contact.
  after(dt) {
    const s = this.guess; if (!s || s.nodes !== this.nodes) return; const N = s.nodes.length * 6, knock = new Float64Array(N), shove = new Map(); let hits = 0;
    for (const [i, { m, I }] of this.felt) { // Rapier's change of speed, turned back into the blow that caused it
      const b = s.nodes[i], v = b.linvel(), w = b.angvel(), o = i * 6, was = s.v, d = [v.x - was[o], v.y - was[o + 1], v.z - was[o + 2]], t = [w.x - was[o + 3], w.y - was[o + 4], w.z - was[o + 5]];
      if (!(Math.hypot(...d) > 1e-6 * (1 + Math.hypot(v.x, v.y, v.z)) || Math.hypot(...t) > 1e-5 * (1 + Math.hypot(w.x, w.y, w.z))) || !this.sim.touching(b)) continue; hits++;
      const q = s.Q[i], l = rotate(conj(q), t), T = rotate(q, l.map((u, k) => u * I[k])); for (let k = 0; k < 3; k++) { knock[o + k] = d[k] * m; knock[o + 3 + k] = T[k]; }
      const x = arr(b.translation()), off = x.map((u, k) => u - (s.X[i][k] + dt * d[k])); if (Math.hypot(...off) > 1e-5) shove.set(i, off); // pushed out of whatever it had sunk into
    }
    if (hits) { const dv = this.back(knock), out = new Float64Array(N); for (const [i, u] of shove) for (let k = 0; k < 3; k++) out[i * 6 + k] = u[k] * this.felt.get(i).m; // the whole bar gives way together, or pushing one piece out would store false energy
      const dx = shove.size ? this.back(out) : out; for (let i = 0; i < N; i++) { s.v[i] += dv[i]; dx[i] += dt * dv[i]; } s.nodes.forEach((_, i) => { const o = i * 6; for (let k = 0; k < 3; k++) s.X[i][k] += dx[o + k]; s.Q[i] = turn(s.Q[i], [dx[o + 3], dx[o + 4], dx[o + 5]]); }); }
    s.nodes.forEach((b, i) => { const o = i * 6, v = s.v, X = s.X[i], Q = s.Q[i]; b.setLinvel({ x: v[o], y: v[o + 1], z: v[o + 2] }, true); b.setAngvel({ x: v[o + 3], y: v[o + 4], z: v[o + 5] }, true); b.setTranslation({ x: X[0], y: X[1], z: X[2] }, true); b.setRotation({ x: Q[0], y: Q[1], z: Q[2], w: Q[3] }, true); s.at[i] = [arr(b.translation()), this.q(b)]; });
  }
  places() {
    const s = this.guess?.nodes === this.nodes ? this.guess : null, X = [], Q = []; // someone may have moved a body between frames
    this.nodes.forEach((b, i) => { const x = arr(b.translation()), q = this.q(b), same = s?.at[i] && x.every((v, k) => v === s.at[i][0][k]) && q.every((v, k) => v === s.at[i][1][k]); X.push(same ? s.X[i] : x); Q.push(same ? s.Q[i] : q); });
    return { X, Q };
  }
  solve(b) { // Cholesky on the narrow band around the diagonal
    const { K, first, start } = this, n = b.length;
    for (let i = 0; i < n; i++) { const si = start[i] - first[i]; for (let j = first[i]; j <= i; j++) { const sj = start[j] - first[j]; let s = K[si + j]; for (let k = Math.max(first[i], first[j]); k < j; k++) s -= K[si + k] * K[sj + k]; K[si + j] = i === j ? Math.sqrt(Math.max(s, 1e-30)) : s / K[sj + j]; } }
    return this.back(b);
  }
  give(e, at) { // how much a unit push e on the piece starting at row `at` moves it
    const { K, first, start } = this, n = this.first.length, y = this.tmp?.length === n ? this.tmp : (this.tmp = new Float64Array(n)); let sum = 0;
    for (let i = at; i < n; i++) { const from = Math.max(at, first[i]); if (i >= at + 6 && first[i] === i - i % 6) break; const si = start[i] - first[i]; let s = i < at + 6 ? e[i - at] : 0; for (let k = from; k < i; k++) s -= K[si + k] * y[k]; y[i] = s / K[si + i]; sum += y[i] * y[i]; }
    return sum;
  }
  back(b) { // answer for another right-hand side, with the factors already worked out
    const { K, first, start } = this, n = b.length, x = Float64Array.from(b);
    for (let i = 0; i < n; i++) { const si = start[i] - first[i]; let s = x[i]; for (let k = first[i]; k < i; k++) s -= K[si + k] * x[k]; x[i] = s / K[si + i]; }
    for (let i = n - 1; i >= 0; i--) { const si = start[i] - first[i]; x[i] /= K[si + i]; for (let k = first[i]; k < i; k++) x[k] -= K[si + k] * x[i]; }
    return x;
  }
  wear() { // bend for good, or break
    const gone = [];
    for (const l of this.links) {
      const at = (y, z) => Math.abs(l.N) / l.A + (Math.abs(z) * l.cy / l.Iz + Math.abs(y) * l.cz / l.Iy) * (l.m.yield ? 1 / 1.5 : 1); // a yielding rectangle carries 1.5 times its first-yield bend
      const s = Math.max(at(l.wa, l.za), at(l.wb, l.zb)), weak = l.soft?.strength ?? 1, limit = (l.m.yield ?? l.m.strength) * weak; l.load = s / limit; l.stress = s;
      if (s <= limit) continue;
      if (!l.m.yield) { gone.push(l); continue; }
      const keep = limit / s; l.ta = l.ta.map((v, i) => i ? v + l.ang[0][i] * (1 - keep) : v); l.tb = l.tb.map((v, i) => i ? v + l.ang[1][i] * (1 - keep) : v); const n = Math.abs(l.N) / l.A; if (n > limit * 0.2) l.L *= 1 + l.N / l.A / l.Em * (1 - keep);
      l.strain += (s - limit) / l.Em; if (l.strain > l.m.stretch) gone.push(l);
    }
    if (gone.length) { this.links = this.links.filter(l => !gone.includes(l)); gone.forEach(l => { l.broken = true; l.load = 0; }); this.broken = (this.broken ?? 0) + gone.length; this.dirty = true; }
  }
}
