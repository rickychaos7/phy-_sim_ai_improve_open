// Heat: every body has one temperature. It moves by touch, along bars, into the air or
// water, and by glowing, and lost motion turns into heat. With the air switched off, things
// can only glow, as in space. Temperatures are in °C.
import { MATERIALS } from './materials.js';
export const STEFAN = 5.670374e-8, ZERO = 273.15;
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
  constructor(sim, { room = 20, speed = 1 } = {}) { this.sim = sim; sim.heat = this; sim.systems.push(this); this.room = room; this.speed = speed; this.T = new Map(); this.made = 0; }
  at(body) { return this.T.get(body.handle) ?? this.room; }
  set(body, T) { this.T.set(body.handle, T); }
  store(body) { const m = this.sim.made.get(body.handle); return m ? m.mass * MATERIALS[m.material].c : Infinity; }
  forget(body) { this.T.delete(body.handle); }
  give(body, joules) { const m = this.sim.made.get(body.handle); if (!m || !joules) return; this.T.set(body.handle, this.at(body) + joules / this.store(body)); }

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
  shape(m) { const { size: s, r, ball } = m; return ball ? { D: 2 * r, A: 4 * Math.PI * r * r } : { D: 2 * r, A: 8 * (s.x * s.y + s.y * s.z + s.x * s.z) }; }
  frame(seconds) {
    const dt = seconds * this.speed, sim = this.sim, all = [...sim.made.values()].filter(m => !m.fixed), T0 = new Map(all.map(m => [m.body.handle, this.at(m.body)])), flow = new Map(all.map(m => [m.body.handle, []]));
    const join = (a, b, G) => { flow.get(a.handle)?.push([b, G]); flow.get(b.handle)?.push([a, G]); };
    for (const l of sim.bars.links) join(l.a, l.b, MATERIALS[l.material].k * l.A / l.L);
    const seen = new Set();
    for (const m of all) { const c = m.body.collider(0); sim.world.contactPairsWith(c, o => { const b = o.parent(), key = m.body.handle < b.handle ? `${m.body.handle}/${b.handle}` : `${b.handle}/${m.body.handle}`; if (seen.has(key)) return; seen.add(key); let hit = 0; sim.world.contactPair(c, o, q => { hit += q.numSolverContacts(); }); if (hit) join(m.body, b, this.touch(m, sim.made.get(b.handle), hit)); }); }
    const now = new Map(T0);
    for (let k = 0; k < 12; k++) for (const m of all) { // solved together, so heat never overshoots
      const h = m.body.handle, T = now.get(h), C = this.store(m.body) / dt, { D, A } = this.shape(m), v = m.body.linvel(), wet = sim.water?.wet.get(h) ?? 0, u = sim.airAt(m.body.translation()), speed = Math.hypot(v.x - u.x, v.y - u.y, v.z - u.z), mean = (T0.get(h) + this.room) / 2;
      const air = !sim.air ? 0 : nusselt('air', D, speed, T0.get(h) - this.room, mean) * FLUID.air.k / D * A * (1 - wet), e = MATERIALS[m.material].glow, a = T0.get(h) + ZERO, b = this.room + ZERO, glow = e * STEFAN * A * (a * a + b * b) * (a + b);
      const wT = sim.water?.T ?? this.room, water = wet ? nusselt('water', D, Math.hypot(v.x, v.y, v.z), T0.get(h) - wT, mean) * FLUID.water.k / D * A * wet : 0;
      let top = C * T0.get(h) + (air + glow * (1 - wet)) * this.room + water * wT, low = C + air + glow * (1 - wet) + water;
      for (const [b, G] of flow.get(h)) { top += G * (now.get(b.handle) ?? this.at(b)); low += G; }
      now.set(h, top / low); if (k === 11 && water && sim.water) sim.water.warm?.(water * (now.get(h) - wT) * dt);
    }
    for (const [h, T] of now) this.T.set(h, T);
  }
  // How easily heat crosses between two touching things: through half of each, over the smaller face.
  touch(a, b, points) {
    if (!b) return 0; const half = m => { const s = m.size; return m.ball ? m.r : Math.min(s.x, s.y, s.z); }, face = m => { const s = m.size; return m.ball ? Math.PI * (0.1 * m.r) ** 2 : 4 * Math.max(s.x * s.y, s.y * s.z, s.x * s.z); };
    const A = Math.min(face(a), face(b)) * Math.min(1, points / 4), k = m => MATERIALS[m.material].k; return A / (Math.min(half(a), 1) / k(a) + Math.min(half(b), 1) / k(b));
  }
}
