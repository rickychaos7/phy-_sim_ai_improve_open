// Wraps the Rapier rigid-body engine and adds the forces and settings that our
// model controls. RAPIER is passed in so the same file runs in Node and browsers.
import { parse, compile } from './formula.js';
import { LAWS } from './model.js';

export const FRAME = 1 / 60, G = 9.81;
export const AIR = { density: 1.204, viscosity: 1.825e-5 }; // 20 °C, sea level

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
    this.flying = []; this.steel = [];
    this.time = 0;
  }
  // size is a ball radius, or half-extents {x,y,z} for a box
  add({ size, pos, rot, vel, spin, mass = 1, fixed = false, friction = 0.5, bounce = 0, fast = false, steel = false }) {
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
    // Boxes are treated as the ball with the same volume, which is only a rough guess.
    const r = ball ? size : Math.cbrt(size.x * size.y * size.z * 6 / Math.PI);
    if (!fixed) this.flying.push({ body, collider, r, ball, k: 0.5 * AIR.density * Math.PI * r * r / mass });
    return body;
  }
  remove(body) { this.steel = this.steel.filter(f => f.body !== body); this.flying = this.flying.filter(f => f.body !== body); this.world.removeRigidBody(body); }
  frame() {
    const dt = this.world.timestep;
    for (let i = 0; i < this.model.substeps; i++) {
      // Half the air's push before the step and half after: this cancels most of the error.
      if (this.air) this.blow(dt / 2);
      for (const { body, collider } of this.steel) collider.setRestitution(this.keep(body.linvel()));
      const before = this.flying.map(f => ({ v: f.body.linvel(), w: f.ball && f.body.angvel() }));
      this.world.step();
      this.flying.forEach((f, n) => this.settle(f, before[n], dt));
      if (this.air) this.blow(dt / 2);
      this.time += dt;
    }
  }
  // The solver adds gravity in equal parts, and moves the body after adding each
  // one, so falling things run slightly ahead. In free flight we take that back
  // exactly. Rapier also caps very fast spin, but nothing slows a ball's spin in
  // free flight here, so we restore it. Touching or jointed bodies are left alone.
  settle({ body, collider }, { v: v0, w }, dt) {
    let free = !this.jointed().has(body.handle);
    if (free) this.world.contactPairsWith(collider, () => { free = false; });
    if (!free) return;
    if (w) body.setAngvel(w, false);
    const v = body.linvel(), p = body.translation(), h = dt / 2 / this.model.solverIterations;
    body.setTranslation({ x: p.x - (v.x - v0.x) * h, y: p.y - (v.y - v0.y) * h, z: p.z - (v.z - v0.z) * h }, false);
  }
  jointed() {
    const n = this.world.impulseJoints.len();
    if (this.links?.n !== n) { this.links = { n, set: new Set() }; this.world.impulseJoints.forEach(j => this.links.set.add(j.body1().handle).add(j.body2().handle)); }
    return this.links.set;
  }
  // Speed kept by a steel ball. Uses its whole speed, so glancing hits are approximate.
  keep(v) { const e = this.law.steel({ v: Math.hypot(v.x, v.y, v.z) }); return e > 0 ? Math.min(1, e) : 0; }
  blow(dt) {
    const u = this.wind;
    for (const { body, r, k, ball } of this.flying) {
      const b = body.linvel();
      let x = b.x - u.x, y = b.y - u.y, z = b.z - u.z; // velocity through the air, not over the ground
      const s = Math.hypot(x, y, z);
      if (s < 1e-6) continue;
      const Re = AIR.density * s * 2 * r / AIR.viscosity;
      if (ball) { // spin pushes the ball sideways, along spin x velocity
        const w = body.angvel(), lx = w.y * z - w.z * y, ly = w.z * x - w.x * z, lz = w.x * y - w.y * x, l = Math.hypot(lx, ly, lz);
        const cl = l > 1e-9 ? this.law.lift({ S: r * l / (s * s), Re }) : 0;
        if (Number.isFinite(cl) && cl) { // turn the velocity without changing its size
          const turn = Math.max(-0.5, Math.min(0.5, k * cl * s * dt)) * s / l, c = s / Math.hypot(s, turn * l);
          x = (x + lx * turn) * c; y = (y + ly * turn) * c; z = (z + lz * turn) * c;
        }
      }
      const cd = this.law.drag({ Re }), f = cd > 0 ? 1 / (1 + k * Math.min(cd, 1e6) * s * dt) : 1; // implicit, so it cannot blow up
      body.setLinvel({ x: x * f + u.x, y: y * f + u.y, z: z * f + u.z }, true);
    }
  }
  free() { this.world.free(); }
}
