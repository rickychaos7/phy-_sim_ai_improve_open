// Heat: heat moves by touch, along bars, into the air or water, and by glowing, and lost motion
// turns into heat. With the air switched off, things can only glow, as in space. Temperatures are in °C.
// Inside each block or ball (not bar pieces, which are thin) heat creeps from the middle to the skin
// through SHELLS nested layers of a stand-in ball, rod or slab (standIn below), so a thick or poorly
// conducting body has a hot middle and a cool skin. at() gives the average temperature.
import { MATERIALS } from './materials.js';
export const STEFAN = 5.670374e-8, ZERO = 273.15, SHELLS = 8;
// One implicit step of heat conduction through nested shells (centre first), with the outside reached
// through the skin: Gs (half a shell) in series with Gx (air, water, glow) at temperature Tx. Touching bodies
// (Gc, at Tc) connect to the outer shell directly, as their own conductance already counts that half shell.
// c: heat stores (J/K), G: conductances between neighbouring shells (W/K). Returns new temperatures and skin.
export function shellStep(T0, c, G, Gs, Gx, Tx, dt, Gc = 0, Tc = 0) {
  const n = T0.length, Gf = Gx > 0 ? Gx * Gs / (Gx + Gs) : 0, Ge = Gf + Gc, Te = Ge > 0 ? (Gf * Tx + Gc * Tc) / Ge : 0, a = new Float64Array(n), b = new Float64Array(n), d = new Float64Array(n);
  for (let i = 0; i < n; i++) { // Thomas algorithm for the three-band system
    const lo = i ? G[i - 1] : 0, hi = i < n - 1 ? G[i] : 0, diag = c[i] / dt + lo + hi + (i === n - 1 ? Ge : 0), rhs = c[i] / dt * T0[i] + (i === n - 1 ? Ge * Te : 0);
    const m = diag - (i ? lo * a[i - 1] : 0); a[i] = hi / m; d[i] = (rhs + (i ? lo * d[i - 1] : 0)) / m;
  }
  for (let i = n - 1; i >= 0; i--) b[i] = d[i] + (i < n - 1 ? a[i] * b[i + 1] : 0);
  return { T: b, skin: Gx > 0 ? (Gs * b[n - 1] + Gx * Tx) / (Gs + Gx) : b[n - 1] };
}
// Shell stores and conductances for a body of heat store C, conductivity k and surface A, treated as a ball
// (p = 3), long rod (p = 2) or slab (p = 1) of half-width R; any p between works. Shell i holds the share
// ((i+1)^p - i^p) / n^p of the heat store, and heat crosses it through the area A (r / R)^(p - 1).
export function shells(C, k, A, R, p = 3, n = SHELLS) {
  const h = R / n, c = new Float64Array(n), G = new Float64Array(n - 1);
  for (let i = 0; i < n; i++) c[i] = C * ((i + 1) ** p - i ** p) / n ** p;
  for (let i = 0; i < n - 1; i++) G[i] = k * A * ((i + 1) / n) ** (p - 1) / h;
  return { c, G, Gs: k * A / (h / 2) };
}
// The ball, rod or slab that stands in for a box of half-sizes a, b, c. Two things are matched: its
// volume-to-surface ratio R / p (so a thin skin warms as fast as the real one; not reachable for near-cubes,
// where p stops at 3), and exactly, the slowest way the real box cools when its skin is held cold, (pi/2)^2 (1/a^2 + 1/b^2 + 1/c^2), which for the stand-in is
// j^2 / R^2, j the first zero of the Bessel function J of order p/2 - 1 (pi/2, 2.405, pi for p = 1, 2, 3).
export function standIn(a, b, c) {
  const V = 8 * a * b * c, A = 8 * (a * b + b * c + a * c), w = Math.PI / 2 * Math.sqrt(1 / a ** 2 + 1 / b ** 2 + 1 / c ** 2);
  const j = p => { const x = p - 2; return 2.4048 + x * (3.1416 - 1.5708) / 2 + x * x * ((3.1416 + 1.5708) / 2 - 2.4048); }; // exact at p = 1, 2, 3
  let p = 2; for (let i = 0; i < 50; i++) p = Math.min(3, Math.max(1, A * j(p) / w / V));
  return { R: j(p) / w, p, A };
}
const FLUID = { // conductivity, viscosity/density, Prandtl number, growth with temperature
  air: { k: 0.0262, nu: 1.516e-5, Pr: 0.71, beta: T => 1 / (T + ZERO) }, water: { k: 0.6, nu: 1.0e-6, Pr: 7, beta: () => 2.1e-4 },
};
// Heat flow from a ball into a fluid: Churchill (1983) for still fluid, Whitaker (1972) for flow.
export function nusselt(kind, D, speed, dT, T) {
  const f = FLUID[kind], Ra = 9.81 * f.beta(T) * Math.abs(dT) * D ** 3 / (f.nu * f.nu) * f.Pr, Re = speed * D / f.nu;
  const still = 0.589 * Ra ** 0.25 / (1 + (0.469 / f.Pr) ** (9 / 16)) ** (4 / 9), flow = (0.4 * Math.sqrt(Re) + 0.06 * Re ** (2 / 3)) * f.Pr ** 0.4;
  return 2 + Math.cbrt(still ** 3 + flow ** 3); // the two mixed in the usual cube-root way
}
export class Heat {
  // speed: how many times faster heat moves than in real life, so slow cooling can be watched
  constructor(sim, { room = 20, speed = 1 } = {}) { this.sim = sim; sim.heat = this; sim.systems.push(this); this.room = room; this.speed = speed; this.T = new Map(); this.inner = new Map(); this.made = 0; }
  at(body) { return this.T.get(body.handle) ?? this.room; }
  set(body, T) { this.T.set(body.handle, T); this.inner.delete(body.handle); }
  // temperatures from the middle out (only for blocks and balls that have been stepped), and at the skin
  layers(body) { return this.inner.get(body.handle)?.T ?? null; }
  skin(body) { return this.inner.get(body.handle)?.skin ?? this.at(body); }
  store(body) { const m = this.sim.made.get(body.handle); return m ? m.mass * MATERIALS[m.material].c : Infinity; }
  forget(body) { this.T.delete(body.handle); this.inner.delete(body.handle); }
  give(body, joules) { const m = this.sim.made.get(body.handle); if (!m || !joules) return; const dT = joules / this.store(body), s = this.inner.get(body.handle); this.T.set(body.handle, this.at(body) + dT); if (s) { s.T = s.T.map(t => t + dT); s.skin += dT; } }

  // Motion lost in a step: compare each touching group's energy before and after, less gravity's work.
  before() { const g = this.sim.world.gravity; this.start = this.sim.flying.map(({ body }) => ({ body, p: body.translation(), v: body.linvel(), w: body.angvel(), I: body.effectiveAngularInertia().elements, g })); }
  after() {
    const sim = this.sim, group = new Map(), find = h => { while (group.get(h) !== h) h = group.get(h); return h; }, lost = new Map();
    for (const { body } of this.start) { const c = body.collider(0); if (!c) continue; sim.world.contactPairsWith(c, o => { let hit = false; sim.world.contactPair(c, o, m => { if (m.numSolverContacts()) hit = true; }); if (!hit) return; const a = body.handle, b = o.parent().handle; if (!group.has(a)) group.set(a, a); if (!group.has(b)) group.set(b, b); if (!o.parent().isFixed()) group.set(find(a), find(b)); else (this.floor ??= new Map()).set(a, b); }); }
    for (const { body, p, v, w, I, g } of this.start) {
      const h = body.handle; if (!group.has(h) || sim.held?.has(h)) continue; const m = body.mass(), u = body.linvel(), o = body.angvel(), q = body.translation(), J = body.effectiveAngularInertia().elements;
      const spin = (e, a) => e[0] * a.x * a.x + e[3] * a.y * a.y + e[5] * a.z * a.z + 2 * (e[1] * a.x * a.y + e[2] * a.x * a.z + e[4] * a.y * a.z);
      const e = 0.5 * m * (v.x ** 2 + v.y ** 2 + v.z ** 2 - u.x ** 2 - u.y ** 2 - u.z ** 2) + 0.5 * (spin(I, w) - spin(J, o)) + m * (g.x * (q.x - p.x) + g.y * (q.y - p.y) + g.z * (q.z - p.z)), r = find(h);
      const t = lost.get(r) ?? { e: 0, who: new Set() }; t.e += e; t.who.add(h); const f = this.floor?.get(h); if (f !== undefined) t.who.add(f); lost.set(r, t);
    }
    this.floor?.clear();
    for (const { e, who } of lost.values()) { if (e <= 0) continue; const all = [...who].map(h => sim.made.get(h)).filter(Boolean), share = all.map(m => { const t = MATERIALS[m.material]; return Math.sqrt(t.k * t.density * t.c); }), sum = share.reduce((a, b) => a + b, 0); // the better conductor takes more
      this.made += e; all.forEach((m, i) => this.give(m.body, e * share[i] / sum)); }
  }
  shape(m) { const { size: s, r, ball } = m; return ball ? { D: 2 * r, A: 4 * Math.PI * r * r, V: 4 / 3 * Math.PI * r ** 3 } : { D: 2 * r, A: 8 * (s.x * s.y + s.y * s.z + s.x * s.z), V: 8 * s.x * s.y * s.z }; }
  form(m) { return m.ball ? { R: m.r, p: 3, A: 4 * Math.PI * m.r * m.r } : standIn(m.size.x, m.size.y, m.size.z); }
  layered(m) { // shells for a block or ball, made on first use at its average temperature
    const h = m.body.handle; if (this.thin.has(h)) return null; let s = this.inner.get(h);
    if (!s) { const f = this.form(m), g = shells(this.store(m.body), MATERIALS[m.material].k, f.A, f.R, f.p), T = this.at(m.body); s = { ...g, T: new Float64Array(SHELLS).fill(T), skin: T }; this.inner.set(h, s); }
    return s;
  }
  frame(seconds) {
    const dt = seconds * this.speed, sim = this.sim, all = [...sim.made.values()].filter(m => !m.fixed), flow = new Map(all.map(m => [m.body.handle, []]));
    this.thin = new Set(sim.bars.links.flatMap(l => [l.a.handle, l.b.handle]));
    const lay = new Map(all.map(m => [m.body.handle, this.layered(m)])), T0 = new Map(all.map(m => [m.body.handle, this.at(m.body)]));
    const S0 = new Map(all.map(m => [m.body.handle, lay.get(m.body.handle)?.skin ?? T0.get(m.body.handle)])); // skin temperatures
    const join = (a, b, G, bar) => { flow.get(a.handle)?.push([b, G, bar]); flow.get(b.handle)?.push([a, G, bar]); };
    for (const l of sim.bars.links) join(l.a, l.b, MATERIALS[l.material].k * l.A / l.L, true);
    const seen = new Set();
    for (const m of all) { const c = m.body.collider(0); sim.world.contactPairsWith(c, o => { const b = o.parent(), key = m.body.handle < b.handle ? `${m.body.handle}/${b.handle}` : `${b.handle}/${m.body.handle}`; if (seen.has(key)) return; seen.add(key); let hit = 0; sim.world.contactPair(c, o, q => { hit += q.numSolverContacts(); }); if (hit) join(m.body, b, this.touch(m, sim.made.get(b.handle), hit)); }); }
    const now = new Map(T0), skin = new Map(S0), edge = new Map(all.map(m => { const s = lay.get(m.body.handle); return [m.body.handle, s ? s.T[SHELLS - 1] : T0.get(m.body.handle)]; })), next = new Map();
    for (let k = 0; k < 12; k++) for (const m of all) { // solved together, so heat never overshoots
      const h = m.body.handle, C = this.store(m.body) / dt, { D, A } = this.shape(m), v = m.body.linvel(), wet = sim.water?.wet.get(h) ?? 0, u = sim.airAt(m.body.translation()), speed = Math.hypot(v.x - u.x, v.y - u.y, v.z - u.z), Ts = S0.get(h), mean = (Ts + this.room) / 2;
      const air = !sim.air ? 0 : nusselt('air', D, speed, Ts - this.room, mean) * FLUID.air.k / D * A * (1 - wet), e = MATERIALS[m.material].glow, a = Ts + ZERO, b = this.room + ZERO, glow = e * STEFAN * A * (a * a + b * b) * (a + b);
      const wT = sim.water?.T ?? this.room, water = wet ? nusselt('water', D, Math.hypot(v.x, v.y, v.z), Ts - wT, mean) * FLUID.water.k / D * A * wet : 0;
      const fl = air + glow * (1 - wet) + water, ft = (air + glow * (1 - wet)) * this.room + water * wT; let top = 0, low = 0;
      for (const [o, G, bar] of flow.get(h)) { top += G * ((bar ? now : edge).get(o.handle) ?? this.at(o)); low += G; }
      const s = lay.get(h);
      if (s) { const r = shellStep(s.T, s.c, s.G, s.Gs, fl, fl ? ft / fl : 0, dt, low, low ? top / low : 0); let q = 0; for (let i = 0; i < SHELLS; i++) q += s.c[i] * r.T[i]; now.set(h, q / (C * dt)); skin.set(h, r.skin); edge.set(h, r.T[SHELLS - 1]); next.set(h, r); }
      else { const T = (C * T0.get(h) + ft + top) / (C + fl + low); now.set(h, T); skin.set(h, T); edge.set(h, T); }
      if (k === 11 && water && sim.water) sim.water.warm?.(water * (skin.get(h) - wT) * dt);
    }
    for (const [h, T] of now) this.T.set(h, T);
    for (const [h, r] of next) { const s = this.inner.get(h); s.T = r.T; s.skin = r.skin; }
  }
  // How easily heat crosses between two touching things, over the smaller face: through half of each bar piece
  // or fixed body, and through half the outer shell of a block or ball (its other shells hold the rest).
  touch(a, b, points) {
    if (!b) return 0; const half = m => { const s = m.size, d = m.ball ? m.r : Math.min(s.x, s.y, s.z); if (m.fixed || this.thin?.has(m.body.handle)) return d; return this.form(m).R / SHELLS / 2; }, face = m => { const s = m.size; return m.ball ? Math.PI * (0.1 * m.r) ** 2 : 4 * Math.max(s.x * s.y, s.y * s.z, s.x * s.z); };
    const A = Math.min(face(a), face(b)) * Math.min(1, points / 4), k = m => MATERIALS[m.material].k; return A / (Math.min(half(a), 1) / k(a) + Math.min(half(b), 1) / k(b));
  }
}
