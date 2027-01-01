// Coils feel forces: from other coils, from magnets and from magnetised steel, and the hoop tension in their own winding.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { SimWorld } from '../engine/world.js';
import { Magnets, MU0, loopField, loopForce, hoopTension, mutual, ironMoment } from '../engine/magnets.js';
import { validate } from '../engine/model.js';
import { readFileSync } from 'node:fs';
import { coilPush, hoopFilaments } from '../reality/physics.js';
const start = validate(JSON.parse(readFileSync(new URL('../model/start.json', import.meta.url))));
const V = (x, y, z) => ({ x, y, z }), Z = [0, 0, 1];
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test('push between two loops matches the published exact values (Babic; Kalantarov-Zeitlin, arXiv 2106.09496)', () => {
  for (const [a, b] of coilPush(RAPIER, start)) near(a, b, 2e-5, 'published example');
});

test('push between two loops on one axis is the slope of the exact mutual inductance, and it settles with more points', () => {
  const a = 0.3, b = 0.2, z = 0.15, h = 1e-6, slope = (mutual(a, b, z + h) - mutual(a, b, z - h)) / (2 * h);
  near(loopForce({ pos: [0, 0, 0], axis: Z, radius: a, current: 1 }, { pos: [0, 0, z], axis: Z, radius: b, current: 1 })[2], slope, 1e-6, 'coaxial');
  const f = n => loopForce({ pos: [0, 0, 0], axis: [0.6, 0, 0.8], radius: 1, current: 2 }, { pos: [0.3, 0.4, 0.5], axis: Z, radius: 0.5, current: 3 }, n);
  const ref = f(384), err = n => Math.hypot(...f(n).map((v, i) => v - ref[i])) / Math.hypot(...ref);
  assert.ok(err(96) < 1e-6 && err(24) > err(48), `settles: ${err(24)} ${err(48)} ${err(96)}`);
  const back = loopForce({ pos: [0.3, 0.4, 0.5], axis: Z, radius: 0.5, current: 3 }, { pos: [0, 0, 0], axis: [0.6, 0, 0.8], radius: 1, current: 2 });
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(ref[i] + back[i]) < 1e-6 * Math.hypot(...ref), 'equal and opposite');
});

test('hoop tension: thin-ring formula against hundreds of filaments filling the winding', () => {
  const [[coarse, T], [fine]] = [hoopFilaments(6), hoopFilaments(12)];
  near(fine, T, 0.003, '864 filaments'); assert.ok(Math.abs(fine - T) < Math.abs(coarse - T) / 2, 'settles');
});

test('the push on a coil from a magnet and from a steel ball is equal and opposite to its push on them', async () => {
  await RAPIER.init();
  const w = new SimWorld(RAPIER, start, { gravity: 0 }), M = new Magnets(w), c = M.coil({ pos: [0, 0, 0], axis: [0, 1, 0], radius: 0.05, current: 20, turns: 50 });
  const b = w.add({ size: 0.006, pos: V(0.02, 0.04, 0.01), mass: 0.01 }), k = M.magnet(b, 1.2, [0.3, 1, 0]);
  const x = [0.02, 0.04, 0.01], m = k.moment, h = 1e-6, onMagnet = [0, 1, 2].map(i => { const u = [...x], d = [...x]; u[i] += h; d[i] -= h; const f = p => m.reduce((s, v, j) => s + v * loopField(c.pos, c.axis, c.radius, c.current, p)[j], 0); return (f(u) - f(d)) / (2 * h); });
  const onCoil = M.forceOn(c); for (let i = 0; i < 3; i++) assert.ok(Math.abs(onCoil[i] + onMagnet[i]) < 1e-4 * Math.hypot(...onMagnet), `magnet ${i}: ${onCoil[i]} against ${-onMagnet[i]}`);
  w.free(); const w2 = new SimWorld(RAPIER, start, { gravity: 0 }), M2 = new Magnets(w2), c2 = M2.coil({ pos: [0, 0, 0], axis: [0, 1, 0], radius: 0.05, current: 20, turns: 50 });
  const s = w2.add({ size: 0.005, pos: V(0.01, 0.06, 0), mass: 0.004, material: 'steel' }); M2.steel(s);
  const y = [0.01, 0.06, 0], mi = ironMoment(M2.field(y), 0.005), pull = M2.slope(y, mi, 1e-6), onCoil2 = M2.forceOn(c2);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(onCoil2[i] + pull[i]) < 1e-3 * Math.hypot(...pull), `steel ${i}: ${onCoil2[i]} against ${-pull[i]}`);
  near(M.hoop(c), MU0 * 1000 ** 2 * (Math.log(8 * 0.05 / (0.05 / 20)) - 0.75) / (4 * Math.PI), 1e-12, 'hoop of the coil');
  w2.free();
});
