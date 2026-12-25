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
export function mutual(a, r, z) { const m = 4 * a * r / ((a + r) ** 2 + z * z), [K, E] = agm(m), k = Math.sqrt(m); return MU0 * Math.sqrt(a * r) * ((2 / k - k) * K - 2 / k * E); }

export class Magnets {
  constructor(sim) { this.sim = sim; this.magnets = []; this.iron = []; this.coils = []; this.charges = []; this.tubes = []; this.ions = []; sim.systems.push(this); }
  // strength is remanence in tesla along the body's own axis. A ball is exact; a block is split into small magnets.
  magnet(body, strength, axis = [0, 1, 0]) {
    const { size, ball, r } = this.sim.made.get(body.handle), V = ball ? 4 / 3 * Math.PI * r ** 3 : 8 * size.x * size.y * size.z, total = strength * V / MU0, spots = [];
    if (ball) spots.push(O); else { const s = [size.x, size.y, size.z], small = Math.min(...s), n = s.map(v => Math.min(4, Math.max(2, Math.round(v / small * 2)))); for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) spots.push([(2 * i + 1) / n[0] - 1, (2 * j + 1) / n[1] - 1, (2 * k + 1) / n[2] - 1].map((v, q) => v * s[q])); }
    const m = { body, moment: axis.map(v => v * total / spots.length), spots, total }; this.magnets.push(m); return m;
  }
  // A cylinder magnet of radius a and half-length b falling down a tube: used for its exact field at the wall.
  tube({ pos, axis = [0, 1, 0], radius, wall, length, conductivity = 56e6 }) { const t = { pos, axis, radius, wall, length, conductivity }; this.tubes.push(t); return t; }
  coil({ pos, axis = [0, 1, 0], radius, current, turns = 1 }) { const c = { pos, axis, radius, current: current * turns, points: ringPoints(pos, axis, radius) }; this.coils.push(c); return c; }
  steel(body) { this.iron.push(body); }
  charge(body, coulombs) { this.charges.push({ body, q: coulombs }); }
  ion({ pos, vel, charge = 1, mass = 1 }) { const i = { x: [...pos], v: [...vel], qm: charge / mass, mass }; this.ions.push(i); return i; }
  forget(body) { for (const k of ['magnets', 'charges']) this[k] = this[k].filter(m => m.body !== body); this.iron = this.iron.filter(b => b !== body); }

  field(p, skip) {
    let B = [0, 0, 0];
    for (const c of this.coils) B = add(B, wireField(c.points, c.current, p));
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
    return Math.ceil(Math.sqrt(fast) / 60 / 0.3);
  }
  before(dt) {
    const sim = this.sim, place = b => { const t = b.translation(), q = b.rotation(); return { x: arr(t), q: [q.x, q.y, q.z, q.w] }; };
    this.live = this.magnets.map(m => { const { x, q } = place(m.body); const t = sim.made.get(m.body.handle); return { ...m, source: m, r: t.ball ? t.r : 0, x, m: rotate(q, m.moment), at: m.spots.map(s => add(x, rotate(q, s))) }; });
    const push = (l, f, p, twist = O) => sim.push(l.body, f, add(cross(add(p, l.x, -1), f), twist));
    const apart = (r, a, b) => { if (!a.r || !b.r) return r; const d = Math.hypot(...r), near = a.r + b.r; return d < near ? r.map(v => v * near / (d || 1)) : r; }; // two balls cannot get closer than touching
    for (let i = 0; i < this.live.length; i++) for (let j = i + 1; j < this.live.length; j++) {
      const a = this.live[i], b = this.live[j];
      for (const p of a.at) for (const s of b.at) { const r = apart(add(s, p, -1), a, b), f = dipoleForce(a.m, b.m, r); const A = dipoleField(a.m, r), B = dipoleField(b.m, r); push(b, f, s, cross(b.m, A)); push(a, f.map(v => -v), p, cross(a.m, B)); }
    }
    if (this.coils.length) for (const l of this.live) for (const s of l.at) { const h = 1e-3 * this.coils[0].radius, B = this.coils.reduce((t, c) => add(t, wireField(c.points, c.current, s)), O), f = [0, 1, 2].map(i => { const u = [...s], w = [...s]; u[i] += h; w[i] -= h; return this.coils.reduce((t, c) => t + dot(l.m, wireField(c.points, c.current, u)) - dot(l.m, wireField(c.points, c.current, w)), 0) / (2 * h); }); push(l, f, s, cross(l.m, B)); }
    // Steel becomes a magnet itself wherever there is a field (a ball of easily magnetised metal).
    for (const body of this.iron) { const { r } = sim.made.get(body.handle), x = arr(body.translation()), B = this.field(x), m = B.map(v => 4 * Math.PI * r ** 3 / MU0 * v), f = this.slope(x, m, r * 0.02);
      sim.push(body, f); for (const l of this.live) for (const s of l.at) push(l, dipoleForce(m, l.m, add(s, x, -1)), s, cross(l.m, dipoleField(m, add(s, x, -1)))); }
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
