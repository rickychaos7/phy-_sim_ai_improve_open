// Magnets, electric coils, electric charge, copper tubes and charged particles.
// Everything is in SI units: tesla, ampere, coulomb.
import { rotate, cross, dot, arr } from './bars.js';
export const MU0 = 4e-7 * Math.PI, COULOMB = 8.9875517923e9;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], O = [0, 0, 0];

// Field of a small magnet m at distance r from it.
export function dipoleField(m, r) { const d2 = dot(r, r), d = Math.sqrt(d2), k = MU0 / (4 * Math.PI * d2 * d), s = 3 * dot(m, r) / d2; return [k * (s * r[0] - m[0]), k * (s * r[1] - m[1]), k * (s * r[2] - m[2])]; }
// Push on small magnet b from small magnet a, with r from a to b.
export function dipoleForce(a, b, r) { const d2 = dot(r, r), d = Math.sqrt(d2), k = 3 * MU0 / (4 * Math.PI * d2 * d2 * d), ab = dot(a, b), ar = dot(a, r), br = dot(b, r), s = ab - 5 * ar * br / d2; return [0, 1, 2].map(i => k * (ar * b[i] + br * a[i] + s * r[i])); }
// Field of a closed wire loop, piece by piece (Biot-Savart, exact for straight pieces).
export function wireField(points, current, p) {
  let x = 0, y = 0, z = 0; const n = points.length; let a = [p[0] - points[n - 1][0], p[1] - points[n - 1][1], p[2] - points[n - 1][2]], la = Math.hypot(...a);
  for (let i = 0; i < n; i++) { const b = [p[0] - points[i][0], p[1] - points[i][1], p[2] - points[i][2]], lb = Math.hypot(...b), c = cross(a, b), k = (la + lb) / (la * lb * (la * lb + dot(a, b)) + 1e-30); x += c[0] * k; y += c[1] * k; z += c[2] * k; a = b; la = lb; }
  const s = MU0 * current / (4 * Math.PI); return [x * s, y * s, z * s];
}
export function ringPoints(centre, axis, radius, n = 48) { const u = Math.abs(axis[1]) < 0.9 ? cross(axis, [0, 1, 0]) : cross(axis, [1, 0, 0]), l = Math.hypot(...u), e = u.map(v => v / l), f = cross(axis, e), R = radius * Math.sqrt((2 * Math.PI / n) / Math.sin(2 * Math.PI / n)); return Array.from({ length: n }, (_, i) => { const t = 2 * Math.PI * i / n; return [0, 1, 2].map(k => centre[k] + R * (Math.cos(t) * e[k] + Math.sin(t) * f[k])); }); } // slightly wider, so its area matches a true circle
// Magnetic flux through a ring of radius r, from a current ring of radius a, a distance z away on the same axis.
function agm(x) { let a = 1, b = Math.sqrt(1 - x), c = Math.sqrt(x), s = c * c / 2, p = 1; while (c > 1e-12) { const t = (a + b) / 2; c = (a - b) / 2; b = Math.sqrt(a * b); a = t; p *= 2; s += p * c * c / 2; } const K = Math.PI / (2 * a); return [K, K * (1 - s)]; }
// Exact field of a thin circular loop of radius a carrying current I, at point p (the standard elliptic-integral
// formula; test/induction.test.js checks it against a 4000-sided loop and the textbook field at the centre). centre and axis (a unit vector) place the loop.
export function loopField(centre, axis, a, I, p) {
  const d = add(p, centre, -1), z = dot(d, axis), side = add(d, axis, -z), rho = Math.hypot(...side), r2 = a * a + rho * rho + z * z, al2 = r2 - 2 * a * rho, be2 = r2 + 2 * a * rho, be = Math.sqrt(be2);
  if (al2 < 1e-24 * a * a) return [0, 0, 0]; // on the wire itself
  const [K, E] = agm(1 - al2 / be2), C = MU0 * I / Math.PI, Bz = C / (2 * al2 * be) * ((a * a - rho * rho - z * z) * E + al2 * K);
  const Br = rho > 1e-12 * a ? C * z / (2 * al2 * be * rho) * (r2 * E - al2 * K) : 0;
  return [0, 1, 2].map(i => Bz * axis[i] + (rho > 1e-12 * a ? Br * side[i] / rho : 0));
}
// Push on thin loop b from the field B(p) of everything else (total current of b = turns x current): F = I ∮ dl x B,
// summed over n equal steps round the true circle (the trapezoid rule, which converges very fast for a smooth loop).
export function loopPush(b, B, n = 96) {
  const ax = b.axis, u = Math.abs(ax[1]) < 0.9 ? cross(ax, [0, 1, 0]) : cross(ax, [1, 0, 0]), l = Math.hypot(...u), e = u.map(v => v / l), f = cross(ax, e); let F = [0, 0, 0];
  for (let i = 0; i < n; i++) { const t = 2 * Math.PI * i / n, c = Math.cos(t), s = Math.sin(t), p = [0, 1, 2].map(k => b.pos[k] + b.radius * (c * e[k] + s * f[k])), dl = [0, 1, 2].map(k => b.radius * (-s * e[k] + c * f[k]) * 2 * Math.PI / n); F = add(F, cross(dl, B(p)), b.current); }
  return F;
}
// Push on thin loop b from thin loop a (each { pos, axis, radius, current }), using a's exact field. test/coilforce.test.js
// checks it against the published exact values of Babic and of Kalantarov-Zeitlin for loops with parallel axes
// (arXiv 2106.09496, examples 1, 4 and 9) and against the slope of the exact mutual inductance for loops on one axis.
export function loopForce(a, b, n = 96) { return loopPush(b, p => loopField(a.pos, a.axis, a.radius, a.current, p), n); }
// Hoop tension (N) in a thin ring of radius a carrying total current I in a round bundle of radius b with the current
// spread evenly over it: the ring's own field pushes it outward with a total radial force (I^2 / 2) dL/da, with
// L = mu0 a (ln(8a/b) - 7/4), so the pull along the wire is T = mu0 I^2 (ln(8a/b) - 3/4) / (4 pi). The same "-3/4" is
// Shafranov's hoop force for a ring of current with internal inductance 1/2 (even current). test/coilforce.test.js checks
// it independently by adding up the pushes between hundreds of thin filaments filling the bundle.
export function hoopTension(a, b, I) { return MU0 * I * I * (Math.log(8 * a / b) - 0.75) / (4 * Math.PI); }
// Points and weights for adding up something over a magnet's volume: Gauss-Legendre along each direction.
const GAUSS = [[-0.8611363116, 0.3478548451], [-0.3399810436, 0.6521451549], [0.3399810436, 0.6521451549], [0.8611363116, 0.3478548451]];
function volumePoints(m) { // in the body's own frame, with weights that add up to 1
  if (m.cylinder) { const { a, b } = m.cylinder, out = []; const nr = 4, nt = 8; for (const [u, wu] of GAUSS) for (let i = 0; i < nr; i++) for (let j = 0; j < nt; j++) { const r = a * Math.sqrt((i + 0.5) / nr), t = 2 * Math.PI * (j + 0.5) / nt; out.push([[r * Math.cos(t), u * b, r * Math.sin(t)], wu / 2 / nr / nt]); } return out; }
  if (!m.size) return [[O, 1]]; // a ball's outside field is exactly that of one small magnet in its middle
  const out = []; for (const [u, wu] of GAUSS) for (const [v, wv] of GAUSS) for (const [w, ww] of GAUSS) out.push([[u * m.size[0], v * m.size[1], w * m.size[2]], wu * wv * ww / 8]); return out;
}
// Soft iron and steel. Below saturation a ball's own magnetism cancels the field inside it (very easily magnetised
// metal: moment = 3 x volume x B / mu0); it can never pass the saturation polarisation Js. Iron at 25 °C: Js = 2.15 T,
// losing it all at the Curie point, 770 °C (table 3 of the University of Birmingham notes "Magnetic Materials
// Background 5: Properties"). In between, Js follows Weiss's mean-field law for spin 1/2, j = tanh(j Tc / T) in
// kelvin, scaled to 2.15 T at 25 °C: a textbook law, not a measured curve (it is known to be rough near the Curie point).
export const IRON = { Js: 2.15, curie: 770, at: 25 };
function weiss(TC) { const t = (TC + 273.15) / (IRON.curie + 273.15); if (t >= 1) return 0; let lo = 0, hi = 1; for (let i = 0; i < 60; i++) { const j = (lo + hi) / 2; j - Math.tanh(j / t) > 0 ? hi = j : lo = j; } return (lo + hi) / 2; }
export const ironJs = (TC = 20) => IRON.Js * weiss(TC) / weiss(IRON.at);
export function ironMoment(B, r, TC = 20) { const V = 4 / 3 * Math.PI * r ** 3, b = Math.hypot(...B); if (!b) return [0, 0, 0]; const m = Math.min(3 * b, ironJs(TC)) * V / MU0; return B.map(v => v * m / b); }
export function mutual(a, r, z) { const m = 4 * a * r / ((a + r) ** 2 + z * z), [K, E] = agm(m), k = Math.sqrt(m); return MU0 * Math.sqrt(a * r) * ((2 / k - k) * K - 2 / k * E); }

export class Magnets {
  constructor(sim) { this.sim = sim; this.magnets = []; this.iron = []; this.coils = []; this.charges = []; this.tubes = []; this.ions = []; this.resolution = 20; sim.systems.push(this); } // resolution: steps per coil radius travelled by a magnet near a coil circuit
  // strength is remanence in tesla along the body's own axis. A ball is exact; a block is split into small magnets.
  magnet(body, strength, axis = [0, 1, 0]) {
    const { size, ball, r } = this.sim.made.get(body.handle), V = ball ? 4 / 3 * Math.PI * r ** 3 : 8 * size.x * size.y * size.z, total = strength * V / MU0, spots = [];
    if (ball) spots.push(O); else { const s = [size.x, size.y, size.z], small = Math.min(...s), n = s.map(v => Math.min(4, Math.max(2, Math.round(v / small * 2)))); for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) spots.push([(2 * i + 1) / n[0] - 1, (2 * j + 1) / n[1] - 1, (2 * k + 1) / n[2] - 1].map((v, q) => v * s[q])); }
    const m = { body, moment: axis.map(v => v * total / spots.length), spots, total, axis, size: ball ? null : [size.x, size.y, size.z] }; this.magnets.push(m); return m;
  }
  // A cylinder magnet of radius a and half-length b falling down a tube: used for its exact field at the wall.
  tube({ pos, axis = [0, 1, 0], radius, wall, length, conductivity = 56e6 }) { const t = { pos, axis, radius, wall, length, conductivity }; this.tubes.push(t); return t; }
  // A coil of `turns` thin loops. Without `resistance` it carries a fixed current. With it, the coil is a circuit:
  // inductance x change of current + resistance x current = voltage - change of the magnetic flux through it
  // (Faraday and Lenz), so moving magnets and other coils drive currents in it. resistance: Infinity is an open coil
  // whose induced voltage is measured (c.emf). Inductance, if not given, is the usual low-frequency formula for a
  // thin ring of round wire of radius `wire`, N^2 mu0 a (ln(8a/wire) - 7/4) (from memory, not looked up: give
  // `inductance` when it matters).
  coil({ pos, axis = [0, 1, 0], radius, current = 0, turns = 1, resistance, inductance, wire = radius / 20, voltage = 0 }) {
    const l = Math.hypot(...axis), ax = axis.map(v => v / l), c = { pos, axis: ax, radius, turns, wire, current: current * turns, points: ringPoints(pos, ax, radius), emf: 0 };
    if (resistance !== undefined) Object.assign(c, { resistance, voltage, inductance: inductance ?? turns * turns * MU0 * radius * (Math.log(8 * radius / wire) - 1.75), I: current, heat: 0 });
    this.coils.push(c); return c;
  }
  // Flux through all turns of coil c from magnet m (moved by `shift`), by reciprocity: the sum over the magnet's volume
  // of magnetisation . (field the coil would make there with one ampere in each turn).
  linkOne(c, m, shift = O) {
    const t = m.body.translation(), q = m.body.rotation(), x = add(arr(t), shift), Q = [q.x, q.y, q.z, q.w], dir = rotate(Q, m.axis); let f = 0;
    for (const [p, w] of (m.points ??= volumePoints(m))) f += w * m.total * dot(dir, loopField(c.pos, c.axis, c.radius, c.turns, add(x, rotate(Q, p))));
    return f;
  }
  linkage(c) { return this.magnets.reduce((s, m) => s + this.linkOne(c, m), 0); }
  // Mutual inductance of two coils (Neumann's formula on 96-sided polygons), worked out once: coils do not move.
  between(a, b) { const k = `${this.coils.indexOf(a)},${this.coils.indexOf(b)}`; this.mutuals ??= new Map(); if (!this.mutuals.has(k)) { const P = ringPoints(a.pos, a.axis, a.radius, 96), Q = ringPoints(b.pos, b.axis, b.radius, 96); let s = 0;
      for (let i = 0; i < 96; i++) { const p0 = P[i], p1 = P[(i + 1) % 96], dp = add(p1, p0, -1), pm = add(p0, dp, 0.5); for (let j = 0; j < 96; j++) { const q0 = Q[j], q1 = Q[(j + 1) % 96], dq = add(q1, q0, -1), qm = add(q0, dq, 0.5); s += dot(dp, dq) / Math.hypot(...add(pm, qm, -1)); } }
      this.mutuals.set(k, MU0 / (4 * Math.PI) * s * a.turns * b.turns); } return this.mutuals.get(k); }
  // Currents for the coming step, solved together with the magnets' speeds, so that strong braking or a magnet
  // bouncing on a coil's field stays calm and keeps its energy books. Each closed circuit obeys
  // L dI/dt + R I + sum of mutual inductance x dI'/dt + (d flux / d position) . velocity = voltage, and each magnet
  // feels I (d flux / d position) from it; gravity is the only other force counted ahead of time. Currents step by the
  // trapezoidal rule (theta = 1/2), which keeps the coil's stored energy exact, except where the circuit's own decay
  // time L/R is shorter than the step: there theta moves towards 1 (backward Euler) so the current does not ring.
  // The voltage from motion uses the magnet's speed at the end of the step, the speed the physics engine moves it by,
  // so the work the coil does on the magnet is exactly the energy the circuit gives up.
  currents(dt) {
    const C = this.coils.filter(c => this.closed(c)), n = C.length; if (!n) return;
    const th = Math.max(0.5, ...C.map(c => 1 - 0.5 * Math.min(1, c.inductance / (c.resistance * dt)))), h = th * dt;
    const grav = arr(this.sim.world.gravity), A = C.map(() => new Float64Array(n + 1));
    const moving = this.magnets.filter(m => !m.body.isFixed()).map(m => { const e = 1e-4 * Math.min(...C.map(c => c.radius)); return { m, mass: m.body.mass(), v: arr(m.body.linvel()),
      g: C.map(c => [0, 1, 2].map(i => { const u = [0, 0, 0]; u[i] = e; return (this.linkOne(c, m, u) - this.linkOne(c, m, u.map(x => -x))) / (2 * e); })) }; });
    // unknowns: the step's average current theta I' + (1 - theta) I in each circuit
    C.forEach((c, i) => { const row = A[i]; row[i] = c.inductance / h + c.resistance;
      C.forEach((d, j) => { if (j !== i) row[j] += this.between(c, d) / h; });
      for (const k of moving) C.forEach((d, j) => { row[j] += dt / k.mass * dot(k.g[i], k.g[j]); });
      row[n] = c.voltage + c.inductance / h * c.I + C.reduce((s, d, j) => j === i ? s : s + this.between(c, d) / h * d.I, 0) - moving.reduce((s, k) => s + dot(k.g[i], add(k.v, grav, dt)), 0); });
    for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let k = i; k <= n; k++) A[r][k] -= f * A[i][k]; } }
    const mean = C.map((c, i) => A[i][n] / A[i][i]);
    C.forEach((c, i) => { c.was = c.I; c.I = (mean[i] - (1 - th) * c.I) / th; c.current = c.I * c.turns; c.heat += mean[i] * mean[i] * c.resistance * dt; });
    for (const k of moving) this.sim.push(k.m.body, C.reduce((f, c, i) => add(f, k.g[i], mean[i]), O));
    C.forEach((c, i) => { c.stiff = moving.reduce((s, k) => Math.max(s, dot(k.g[i], k.g[i]) / k.mass), 0); }); // squared (flux slope) / mass, for steps()
  }
  closed(c) { return c.resistance !== undefined && c.resistance !== Infinity; }
  // After the step: the voltage each coil felt from moving magnets and from changing currents in the other coils.
  induced(dt) {
    const C = this.coils.filter(c => c.resistance !== undefined); if (!C.length) return;
    for (const c of C) { const now = this.linkage(c), change = c.flux === undefined ? 0 : now - c.flux; c.flux = now;
      c.emf = -change / dt - C.reduce((s, d) => d === c || d.resistance === Infinity ? s : s + this.between(c, d) * (d.I - (d.was ?? d.I)) / dt, 0); }
  }
  // What the support of coil c must hold: the push on it (N) from the other coils, magnets and magnetised steel balls,
  // worked out where they are now (Newton's third law: equal and opposite to the coil's push on them), and the hoop
  // tension in its winding from its own current (N), the load that tries to burst a magnet. Worked out when asked, so
  // scenes that never ask pay nothing. Coils themselves stay where they were put.
  forceOn(c) {
    const place = m => { const t = m.body.translation(), q = m.body.rotation(), x = arr(t), Q = [q.x, q.y, q.z, q.w]; return { m: rotate(Q, m.moment), at: m.spots.map(s => add(x, rotate(Q, s))) }; };
    const mags = this.magnets.map(place);
    const others = this.coils.filter(d => d !== c && d.current), outside = p => { let B = others.reduce((t, d) => add(t, loopField(d.pos, d.axis, d.radius, d.current, p)), O); for (const m of mags) for (const s of m.at) B = add(B, dipoleField(m.m, add(p, s, -1))); return B; };
    const iron = this.iron.map(body => { const x = arr(body.translation()), { r } = this.sim.made.get(body.handle); return { x, m: ironMoment(this.field(x), r, this.sim.heat?.at(body) ?? 20) }; });
    return loopPush(c, p => iron.reduce((t, s) => add(t, dipoleField(s.m, add(p, s.x, -1))), outside(p)));
  }
  hoop(c) { return hoopTension(c.radius, c.wire, c.current); }
  steel(body) { this.iron.push(body); }
  charge(body, coulombs) { this.charges.push({ body, q: coulombs }); }
  ion({ pos, vel, charge = 1, mass = 1 }) { const i = { x: [...pos], v: [...vel], qm: charge / mass, mass }; this.ions.push(i); return i; }
  forget(body) { for (const k of ['magnets', 'charges']) this[k] = this[k].filter(m => m.body !== body); this.iron = this.iron.filter(b => b !== body); }

  field(p, skip) {
    let B = [0, 0, 0];
    for (const c of this.coils) if (c.current) B = add(B, loopField(c.pos, c.axis, c.radius, c.current, p));
    for (const m of this.live ?? []) if (m.body !== skip) for (const s of m.at) B = add(B, dipoleField(m.m, add(p, s, -1)));
    return B;
  }
  slope(p, m, h, skip) { // force on a small magnet m: how m.B changes from place to place
    return [0, 1, 2].map(i => { const a = [...p], b = [...p]; a[i] += h; b[i] -= h; return (dot(m, this.field(a, skip)) - dot(m, this.field(b, skip))) / (2 * h); });
  }
  // Steps per frame needed to follow the fastest magnet: a strong one twists like a stiff spring.
  // Looks ahead: pairs may be at half their present distance, or touching, by the end of the frame.
  steps() {
    let fast = 0; const P = this.magnets.map(m => { const t = this.sim.made.get(m.body.handle), s = t.size, e = m.body.isFixed() ? null : m.body.effectiveAngularInertia().elements; return { x: arr(m.body.translation()), r: t.ball ? t.r : Math.min(s.x, s.y, s.z), M: Math.abs(m.total), I: e ? Math.min(e[0], e[3], e[5]) : Infinity }; });
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j], d = Math.max(a.r + b.r, Math.hypot(...add(a.x, b.x, -1)) / 2); fast = Math.max(fast, MU0 * a.M * b.M / (2 * Math.PI * d ** 3) / Math.min(a.I, b.I)); }
    let n = Math.ceil(Math.sqrt(fast) / 60 / 0.3);
    // A magnet passing a coil circuit: steps short enough that it moves a twentieth of the coil's radius in each.
    // A magnet held by a closed coil's current bobs like a weight on a spring of frequency (flux slope) / sqrt(mass x inductance).
    for (const c of this.coils) if (c.stiff) n = Math.max(n, Math.ceil(Math.sqrt(c.stiff / c.inductance) / 60 / 0.3));
    for (const c of this.coils) if (c.resistance !== undefined) for (const m of this.magnets) { const x = arr(m.body.translation()), v = Math.hypot(...arr(m.body.linvel())), d = Math.hypot(...add(x, c.pos, -1)); if (d < 8 * c.radius + v / 60) n = Math.max(n, Math.ceil(v / 60 / (c.radius / this.resolution))); }
    return n;
  }
  after(dt) { this.induced(dt); this.ironPull(); } // after the bodies have moved, so the change of flux belongs to this step
  ironPull() { this.live ??= []; for (const body of this.iron) { if (!body.isDynamic() || this.sim.held?.has(body.handle)) continue; const { r } = this.sim.made.get(body.handle), x = arr(body.translation()), m = ironMoment(this.field(x), r, this.sim.heat?.at(body) ?? 20); this.sim.push(body, this.slope(x, m, r * 0.02).map(v => v / 2)); } }
  before(dt) {
    this.currents(dt);
    const sim = this.sim, place = b => { const t = b.translation(), q = b.rotation(); return { x: arr(t), q: [q.x, q.y, q.z, q.w] }; };
    this.live = this.magnets.map(m => { const { x, q } = place(m.body); const t = sim.made.get(m.body.handle); return { ...m, source: m, r: t.ball ? t.r : 0, x, m: rotate(q, m.moment), at: m.spots.map(s => add(x, rotate(q, s))) }; });
    const push = (l, f, p, twist = O) => sim.push(l.body, f, add(cross(add(p, l.x, -1), f), twist));
    const apart = (r, a, b) => { if (!a.r || !b.r) return r; const d = Math.hypot(...r), near = a.r + b.r; return d < near ? r.map(v => v * near / (d || 1)) : r; }; // two balls cannot get closer than touching
    for (let i = 0; i < this.live.length; i++) for (let j = i + 1; j < this.live.length; j++) {
      const a = this.live[i], b = this.live[j];
      for (const p of a.at) for (const s of b.at) { const r = apart(add(s, p, -1), a, b), f = dipoleForce(a.m, b.m, r); const A = dipoleField(a.m, r), B = dipoleField(b.m, r); push(b, f, s, cross(b.m, A)); push(a, f.map(v => -v), p, cross(a.m, B)); }
    }
    const fixedC = this.coils.filter(c => !this.closed(c) && c.current); // closed circuits push magnets in currents(), together with their own currents
    if (this.coils.length) for (const l of this.live) for (const s of l.at) { const h = 1e-3 * this.coils[0].radius, B = this.coils.reduce((t, c) => c.current ? add(t, loopField(c.pos, c.axis, c.radius, c.current, s)) : t, O), f = [0, 1, 2].map(i => { const u = [...s], w = [...s]; u[i] += h; w[i] -= h; return fixedC.reduce((t, c) => t + dot(l.m, loopField(c.pos, c.axis, c.radius, c.current, u)) - dot(l.m, loopField(c.pos, c.axis, c.radius, c.current, w)), 0) / (2 * h); }); push(l, f, s, cross(l.m, B)); }
    // Steel becomes a magnet itself wherever there is a field, up to saturation, less when hot, not at all past 770 °C.
    // Half the pull before the step and half after it, where the ball has got to (velocity Verlet): with the whole pull
    // at the start, the ball runs ahead of the exact motion when the pull grows fast (0.7% with one step per frame).
    // A steel ball that is a bar piece takes the whole pull at once, in the bar's own equations.
    for (const body of this.iron) { const { r } = sim.made.get(body.handle), x = arr(body.translation()), m = ironMoment(this.field(x), r, sim.heat?.at(body) ?? 20), f = this.slope(x, m, r * 0.02);
      sim.push(body, sim.held?.has(body.handle) ? f : f.map(v => v / 2)); for (const l of this.live) for (const s of l.at) push(l, dipoleForce(m, l.m, add(s, x, -1)), s, cross(l.m, dipoleField(m, add(s, x, -1)))); }
    for (let i = 0; i < this.charges.length; i++) { const a = this.charges[i], x = arr(a.body.translation());
      for (let j = i + 1; j < this.charges.length; j++) { const b = this.charges[j], r = add(arr(b.body.translation()), x, -1), d = Math.hypot(...r), k = COULOMB * a.q * b.q / d ** 3, f = r.map(v => v * k); sim.push(b.body, f); sim.push(a.body, f.map(v => -v)); }
      if (this.coils.length || this.live.length) sim.push(a.body, cross(arr(a.body.linvel()), this.field(x)).map(v => v * a.q)); }
    for (const t of this.tubes) for (const l of this.live) this.brake(t, l, dt);
    this.fly(dt);
  }
  // A magnet moving through a copper tube drives a current round it, and the current pushes
  // back (Faraday and Lenz). Force = speed x sum over the tube of (change of flux)^2 / resistance.
  drag(t, magnet, s) { // s: how far along the tube the magnet is, from its middle
    const { a, b = 0, moment } = magnet, r = t.radius + t.wall / 2, perMetre = 1 / (t.conductivity * t.wall) * 2 * Math.PI * r, lo = -t.length / 2 - s, hi = t.length / 2 - s, reach = 12 * Math.max(r, b); // resistance of a ring one metre long
    const from = Math.max(lo, -reach), to = Math.min(hi, reach); if (to <= from) return 0;
    const n = Math.max(40, Math.ceil((to - from) / (r / 12))), h = (to - from) / n; let sum = 0;
    for (let i = 0; i < n; i++) { const z = from + (i + 0.5) * h; let slope;
      if (a) { const I = moment / (Math.PI * a * a * 2 * b); slope = I * (mutual(a, r, z + b) - mutual(a, r, z - b)); } // a cylinder magnet is a sheet of current round its side
      else slope = MU0 * moment / 2 * r * r * -3 * z / (r * r + z * z) ** 2.5; // a small magnet
      sum += slope * slope * h; }
    return sum / perMetre;
  }
  brake(t, l, dt) {
    const d = add(l.x, t.pos, -1), s = dot(d, t.axis), off = Math.hypot(...add(d, t.axis, -s)); const inside = off < t.radius && Math.abs(s) < t.length / 2 + 4 * t.radius;
    const was = l.source.inTube; if (inside ? was !== t : was === t) { l.source.inTube = inside ? t : null; l.body.setGravityScale(inside ? 0 : 1, true); } // we add gravity ourselves in the tube, together with the braking
    if (!inside) return;
    const g = l.cylinder ? { ...l.cylinder, moment: l.total } : { moment: Math.abs(dot(l.m, t.axis)) * l.spots.length }, key = `${Math.round(s / t.radius * 8)}`;
    t.known ??= new Map(); const id = `${l.body.handle}/${key}`; if (!t.known.has(id)) { if (t.known.size > 5000) t.known.clear(); t.known.set(id, this.drag(t, g, s)); }
    const k = t.known.get(id), v = l.body.linvel(), u = v.x * t.axis[0] + v.y * t.axis[1] + v.z * t.axis[2], gr = this.sim.world.gravity, G = (gr.x * t.axis[0] + gr.y * t.axis[1] + gr.z * t.axis[2]) * dt, m = l.body.mass(), c = k * dt / m;
    const w = (u + G) / (1 + c), axis = t.axis; // solved ahead of time, so strong braking stays calm
    l.body.setLinvel({ x: v.x + gr.x * dt + (w - u - G) * axis[0], y: v.y + gr.y * dt + (w - u - G) * axis[1], z: v.z + gr.z * dt + (w - u - G) * axis[2] }, true); t.power = k * w * w;
  }
  // Charged particles circle round field lines (Boris's method, which never gains or loses energy in a magnet).
  fly(dt) {
    for (const p of this.ions) { let left = dt; while (left > 1e-12) {
      const B = this.field(p.x), w = Math.abs(p.qm) * Math.hypot(...B), h = Math.min(left, 0.15 / (w || 1)), x = add(p.x, p.v, h / 2), C = this.field(x), t = C.map(v => v * p.qm * h / 2), s = t.map(v => 2 * v / (1 + dot(t, t))), u = add(p.v, cross(p.v, t)); p.v = add(p.v, cross(u, s)); p.x = add(x, p.v, h / 2); left -= h; } }
  }
}
