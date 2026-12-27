// Coils as circuits: induced voltage, currents that push back on magnets, and coils that feel each other.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { SimWorld } from '../engine/world.js';
import { Magnets, MU0, loopField, wireField, ringPoints, mutual } from '../engine/magnets.js';
import { validate } from '../engine/model.js';
import { coilDrop } from '../reality/physics.js';
import { readFileSync } from 'node:fs';
const start = validate(JSON.parse(readFileSync(new URL('../model/start.json', import.meta.url))));
const V = (x, y, z) => ({ x, y, z });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test('exact loop field matches a 4000-sided wire loop and the textbook centre field', () => {
  const c = [0.1, 0.2, -0.3], ax = [0.6, 0, 0.8], pts = ringPoints(c, ax, 0.5, 4000);
  for (const p of [[0.3, 0.25, 0.1], [0.4, -0.1, -0.2], [0.4, 0.2, 0.1]]) { const a = loopField(c, ax, 0.5, 3, p), b = wireField(pts, 3, p); for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[i] - b[i]) < 1e-5 * Math.hypot(...b)); }
  near(Math.hypot(...loopField(c, ax, 0.5, 3, c)), MU0 * 3 / (2 * 0.5), 1e-9, 'centre');
});

test('a small magnet coasting through an open ring gives the exact voltage, and it settles with smaller steps', async () => {
  await RAPIER.init();
  const run = (sub) => { const w = new SimWorld(RAPIER, { ...start, substeps: sub }, { gravity: 0 }), M = new Magnets(w), a = 0.05, N = 10, v = 2, m = 1.5;
    const c = M.coil({ pos: [0, 0, 0], radius: a, turns: N, resistance: Infinity }); M.steps = () => sub; // fixed steps for this test
    const b = w.add({ size: 0.005, pos: V(0, 0.3, 0), vel: V(0, -v, 0), mass: 0.01 }); const k = M.magnet(b, 1); k.total = m;
    let worst = 0, t = 0; w.systems.push({ after(dt) { t += dt; const z = 0.3 - v * (t - dt / 2), exact = -3 * MU0 * m * N * a * a * v * z / (2 * (a * a + z * z) ** 2.5); worst = Math.max(worst, Math.abs(c.emf - exact)); } });
    for (let i = 0; i < 30; i++) w.frame(); w.free(); return worst / (3 * MU0 * m * N * v / (2 * a * a) * 0.5 / 1.25 ** 2.5); };
  const coarse = run(2), fine = run(8);
  assert.ok(fine < 0.003, `fine steps: ${fine}`); assert.ok(fine < coarse / 3, `settles: ${coarse} -> ${fine}`);
});

test('a coil switched onto a battery follows I = V/R (1 - exp(-R t / L))', async () => {
  await RAPIER.init(); const w = new SimWorld(RAPIER, start, { gravity: 0 }), M = new Magnets(w), L = 0.01, R = 2, U = 4;
  const c = M.coil({ pos: [0, 0, 0], radius: 0.1, turns: 100, resistance: R, inductance: L, voltage: U }); M.steps = () => 64;
  for (let i = 0; i < 2; i++) w.frame(); const t = 2 / 60; near(c.I, U / R * (1 - Math.exp(-R * t / L)), 0.01, 'current');
  w.free();
});

test('mutual inductance from Neumann sums matches the exact formula, and a transformer keeps its energy books', async () => {
  await RAPIER.init(); const w = new SimWorld(RAPIER, start, { gravity: 0 }), M = new Magnets(w);
  const p = M.coil({ pos: [0, 0, 0], radius: 0.1, turns: 50, resistance: 1, voltage: 10, inductance: 0.05 }), s = M.coil({ pos: [0, 0.05, 0], radius: 0.08, turns: 30, resistance: 0.5, inductance: 0.01 });
  near(M.between(p, s), 50 * 30 * mutual(0.1, 0.08, 0.05), 0.002, 'mutual');
  M.steps = () => 64; let given = 0; w.systems.push({ after(dt) { given += p.voltage * p.I * dt; } });
  w.frame();
  assert.ok(Math.abs(s.I) > 0.01, 'secondary current'); assert.ok(s.I * p.I < 0, 'Lenz: secondary current opposes the primary');
  const Mm = M.between(p, s), stored = 0.5 * p.inductance * p.I ** 2 + 0.5 * s.inductance * s.I ** 2 + Mm * p.I * s.I;
  near(p.heat + s.heat + stored, given, 0.02, 'energy'); w.free();
});

// The magnet is kept on the axis: off it, a magnet held up by a coil's current slides sideways.
test('a magnet falling through a shorted coil slows down, and the motion it loses becomes heat in the coil', async () => {
  await RAPIER.init(); const w = new SimWorld(RAPIER, start), M = new Magnets(w), c = M.coil({ pos: [0, 0, 0], radius: 0.012, turns: 200, resistance: 0.2, wire: 0.003 });
  const b = w.add({ size: V(0.0075, 0.0075, 0.0075), pos: V(0, 0.1, 0), mass: 0.02 }), k = M.magnet(b, 1.2); b.lockRotations(true, true); b.setEnabledTranslations(false, true, false, true); k.cylinder = { a: 0.0075, b: 0.0075 }; k.total = 1.2 * Math.PI * 0.0075 ** 3 * 2 / MU0;
  while (b.translation().y > -0.06) w.frame(); const y = b.translation().y, v = b.linvel().y, lost = 0.02 * (9.81 * (0.1 - y) - 0.5 * v * v);
  const free = Math.sqrt(2 * 9.81 * (0.1 - y)); assert.ok(-v < free * 0.98, `slowed: ${-v} against ${free}`);
  near(c.heat + 0.5 * c.inductance * c.I ** 2, lost, 0.02, 'energy'); w.free();
});

test('the coil-drop check settles: halving the step changes the peak voltage and peak spacing by under 1%', async () => {
  await RAPIER.init(); const a = coilDrop(RAPIER, start, 20, 0.3, 9.76, 10), b = coilDrop(RAPIER, start, 20, 0.3, 9.76, 20);
  near(a.volts, b.volts, 0.01, 'volts'); near(a.ms, b.ms, 0.01, 'ms');
});
