// Wraps the Rapier rigid-body engine and adds the forces and settings that our
// model controls. RAPIER is passed in so the same file runs in Node and browsers.
import { parse, compile } from './formula.js';
import { LAWS } from './model.js';
import { Bars, rotate } from './bars.js';

export const FRAME = 1 / 60, G = 9.81;
export const AIR = { density: 1.204, viscosity: 1.825e-5 }; // 20 °C, sea level
export const BLOCK = 1.05; // drag coefficient of a cube facing the wind, Hoerner

export class SimWorld {
  constructor(RAPIER, model, { gravity = G, air = false, wind = { x: 0, y: 0, z: 0 } } = {}) {
    this.R = RAPIER; this.model = model; this.air = air; this.wind = wind;
    this.world = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
    this.world.timestep = FRAME / model.substeps;
    const p = this.world.integrationParameters;
    p.numSolverIterations = model.solverIterations;
    p.numInternalPgsIterations = model.innerIterations;
    p.contact_natural_frequency = model.contactFrequency;
    this.law = Object.fromEntries(Object.entries(LAWS).map(([k, l]) => [k, compile(parse(model[k] ?? l.start, l.vars))]));
    this.flying = []; this.steel = []; this.fans = []; this.through = new Map(); this.made = new Map(); // made: what each body is made of
    this.loads = []; this.push3 = new Map(); this.bars = new Bars(this); this.systems = []; // each may have before(dt), after(dt) and frame(seconds)
    this.time = 0;
  }
  // size is a ball radius, or half-extents {x,y,z} for a box
  add({ size, pos, rot, vel, spin, mass = 1, fixed = false, friction = 0.5, bounce = 0, fast = false, steel = false, material, dry = false }) {
    const { RigidBodyDesc: B, ColliderDesc: C } = this.R, ball = typeof size === 'number';
    const d = (fixed ? B.fixed() : B.dynamic()).setTranslation(pos.x, pos.y, pos.z).setCanSleep(false).setCcdEnabled(fast);
    if (rot) d.setRotation(rot);
    if (vel) d.setLinvel(vel.x, vel.y, vel.z);
    if (spin) d.setAngvel(spin);
    const body = this.world.createRigidBody(d);
    const c = (ball ? C.ball(size) : C.cuboid(size.x, size.y, size.z)).setMass(mass).setFriction(friction).setRestitution(bounce);
    c.setFrictionCombineRule(this.R.CoefficientCombineRule.Average).setRestitutionCombineRule(this.R.CoefficientCombineRule.Max);
    const collider = this.world.createCollider(c, body);
    if (steel && !fixed) this.steel.push({ body, collider });
    const r = ball ? size : Math.cbrt(size.x * size.y * size.z * 6 / Math.PI);
    this.made.set(body.handle, { body, size, ball, r, mass, material: material ?? (steel ? 'steel' : 'wood'), fixed, dry }); // dry: the wall of a tank, which its water already knows about
    if (!fixed) this.flying.push({ body, collider, r, ball, size, mass, k: 0.5 * AIR.density * Math.PI * r * r / mass });
    return body;
  }
  // Push a body with a force (and a turning force) for one step. Bars take it into their own equations.
  push(body, f, t = [0, 0, 0], dt = this.world.timestep) {
    if (this.held?.has(body.handle)) { const p = this.push3.get(body.handle) ?? [0, 0, 0, 0, 0, 0]; for (let i = 0; i < 3; i++) { p[i] += f[i]; p[i + 3] += t[i]; } this.push3.set(body.handle, p); }
    else if (body.isDynamic()) { body.applyImpulse({ x: f[0] * dt, y: f[1] * dt, z: f[2] * dt }, true); body.applyTorqueImpulse({ x: t[0] * dt, y: t[1] * dt, z: t[2] * dt }, true); }
  }
  ignore(a, b) { // let two bodies pass through each other
    for (const [x, y] of [[a, b], [b, a]]) { if (!this.through.has(x.handle)) this.through.set(x.handle, new Set()); this.through.get(x.handle).add(y.handle); }
    for (const x of [a, b]) if (!x.isFixed()) x.collider(0)?.setActiveHooks(this.R.ActiveHooks.FILTER_CONTACT_PAIRS);
    this.queue ??= new this.R.EventQueue(true); // Rapier only calls hooks when it is given one
    this.hooks ??= { filterContactPair: (c1, c2, x, y) => this.through.get(x)?.has(y) ? null : this.R.SolverFlags.COMPUTE_IMPULSE, filterIntersectionPair: () => true };
  }
  remove(body) { this.made.delete(body.handle); this.bars.forget(body); this.systems.forEach(s => s.forget?.(body)); this.steel = this.steel.filter(f => f.body !== body); this.flying = this.flying.filter(f => f.body !== body); this.world.removeRigidBody(body); }
  frame() {
    const steps = Math.min(64, Math.max(this.model.substeps, this.bars.steps(), ...this.systems.map(s => s.steps?.() ?? 0))), dt = this.world.timestep = FRAME / steps; // strong magnets need smaller steps
    const firm = this.systems.length || this.bars.links.length ? 120 : 0; this.world.integrationParameters.contact_natural_frequency = Math.max(firm, this.model.contactFrequency); // soft contacts let strong magnets and heavy loads sink in
    for (let i = 0; i < steps; i++) {
      // Half the air's push before the step and half after: this cancels most of the error.
      if (this.air) this.blow(dt / 2);
      for (const { body, collider } of this.steel) collider.setRestitution(this.keep(body.linvel()));
      for (const f of this.loads) f(this, dt);
      for (const s of this.systems) s.before?.(dt);
      this.bars.before(dt);
      const before = this.flying.map(f => ({ v: f.body.linvel(), w: f.ball && f.body.angvel() }));
      this.queue ? this.world.step(this.queue, this.hooks) : this.world.step();
      this.flying.forEach((f, n) => this.settle(f, before[n], dt));
      this.bars.after(dt); for (const s of this.systems) s.after?.(dt);
      if (this.air) this.blow(dt / 2);
      this.time += dt;
    }
    for (const s of this.systems) s.frame?.(FRAME);
  }
  // The solver adds gravity in equal parts, and moves the body after adding each
  // one, so falling things run slightly ahead. In free flight we take that back
  // exactly. Rapier also caps very fast spin, but nothing slows a ball's spin in
  // free flight here, so we restore it. Touching or jointed bodies are left alone.
  settle({ body, collider }, { v: v0, w }, dt) {
    let free = !this.jointed().has(body.handle) && !this.held?.has(body.handle);
    if (free) this.world.contactPairsWith(collider, () => { free = false; });
    if (!free) return;
    if (w) body.setAngvel(w, false);
    const v = body.linvel(), p = body.translation(), h = dt / 2 / this.model.solverIterations;
    body.setTranslation({ x: p.x - (v.x - v0.x) * h, y: p.y - (v.y - v0.y) * h, z: p.z - (v.z - v0.z) * h }, false);
  }
  touching(body) { let hit = this.jointed().has(body.handle); const c = body.collider(0); this.world.contactPairsWith(c, o => this.world.contactPair(c, o, m => { if (m.numSolverContacts()) hit = true; })); return hit; }
  jointed() {
    const n = this.world.impulseJoints.len();
    if (this.links?.n !== n) { this.links = { n, set: new Set() }; this.world.impulseJoints.forEach(j => this.links.set.add(j.body1().handle).add(j.body2().handle)); }
    return this.links.set;
  }
  // Speed kept by a steel ball. Uses its whole speed, so glancing hits are approximate.
  keep(v) { const e = this.law.steel({ v: Math.hypot(v.x, v.y, v.z) }); return e > 0 ? Math.min(1, e) : 0; }
  // Wind plus any fans. A fan is a round jet: it keeps its speed for about 6 widths,
  // then slows as 5.8 widths / distance while it spreads (Hussein, Capp and George 1994).
  airAt(p) {
    const u = { ...this.wind };
    for (const { pos, dir, width: D, speed } of this.fans) {
      const x = p.x - pos[0], y = p.y - pos[1], z = p.z - pos[2], s = x * dir[0] + y * dir[1] + z * dir[2]; if (s < 0) continue;
      const r = Math.hypot(x - s * dir[0], y - s * dir[1], z - s * dir[2]), half = Math.max(D / 2, 0.094 * s), v = speed * Math.min(1, 5.8 * D / Math.max(s, 1e-6)) * Math.exp(-Math.LN2 * (r / half) ** 2);
      u.x += v * dir[0]; u.y += v * dir[1]; u.z += v * dir[2];
    }
    return u;
  }
  blow(dt) {
    for (const { body, r, k, ball, size, mass } of this.flying) {
      const u = this.fans.length ? this.airAt(body.translation()) : this.wind, dry = 1 - (this.water?.wet.get(body.handle) ?? 0); if (dry <= 0) continue;
      const b = body.linvel();
      let x = b.x - u.x, y = b.y - u.y, z = b.z - u.z; // velocity through the air, not over the ground
      const s = Math.hypot(x, y, z);
      if (s < 1e-6) continue;
      if (!ball) { // a block feels the wind on each of its faces, so a tilted board is pushed sideways too
        const q = body.rotation(), v = rotate([-q.x, -q.y, -q.z, q.w], [x, y, z]), A = [size.y * size.z, size.x * size.z, size.x * size.y], c = 0.5 * AIR.density * BLOCK * 4 * s * dt * dry / mass;
        const n = rotate([q.x, q.y, q.z, q.w], v.map((w, i) => w / (1 + c * A[i]))); body.setLinvel({ x: n[0] + u.x, y: n[1] + u.y, z: n[2] + u.z }, true); continue;
      }
      const Re = AIR.density * s * 2 * r / AIR.viscosity;
      { // spin pushes the ball sideways, along spin x velocity
        const w = body.angvel(), lx = w.y * z - w.z * y, ly = w.z * x - w.x * z, lz = w.x * y - w.y * x, l = Math.hypot(lx, ly, lz);
        const cl = l > 1e-9 ? this.law.lift({ S: r * l / (s * s), Re }) : 0;
        if (Number.isFinite(cl) && cl) { // turn the velocity without changing its size
          const turn = Math.max(-0.5, Math.min(0.5, k * cl * s * dt)) * s / l, c = s / Math.hypot(s, turn * l);
          x = (x + lx * turn) * c; y = (y + ly * turn) * c; z = (z + lz * turn) * c;
        }
      }
      const cd = this.law.drag({ Re }), f = cd > 0 ? 1 / (1 + k * dry * Math.min(cd, 1e6) * s * dt) : 1; // implicit, so it cannot blow up
      body.setLinvel({ x: x * f + u.x, y: y * f + u.y, z: z * f + u.z }, true);
    }
  }
  free() { this.queue?.free(); this.world.free(); }
}
