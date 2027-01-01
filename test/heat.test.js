// Heat inside thick bodies: nested shells checked against exact answers, energy bookkeeping and a finer grid.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { shellStep, shells, standIn } from '../engine/heat.js';
import { Heat } from '../engine/heat.js';
import { MATERIALS } from '../engine/materials.js';
import { SimWorld } from '../engine/world.js';
import { validate } from '../engine/model.js';
import { ballExact } from '../reality/physics.js';
import { readFileSync } from 'node:fs';
const start = JSON.parse(readFileSync(new URL('../model/start.json', import.meta.url)));

test('shells keep every joule: heat lost equals heat that left through the skin', () => {
  const g = shells(1000, 40, 0.1, 0.05, 3), dt = 2; let T = new Float64Array(8).fill(300), lost = 0;
  for (let i = 0; i < 50; i++) { const Gf = 20 * g.Gs / (20 + g.Gs), r = shellStep(T, g.c, g.G, g.Gs, 20, 20, dt); lost += Gf * (r.T[7] - 20) * dt; T = r.T; }
  const left = T.reduce((s, t, i) => s + g.c[i] * (300 - t), 0);
  assert.ok(Math.abs(left - lost) / left < 1e-9, `${left} vs ${lost}`);
});

test('a ball cooled from outside matches the exact answer, and gets closer with more shells', () => {
  const R = 0.05, k = 40, rc = 3.6e6, A = 4 * Math.PI * R * R, V = A * R / 3, Bi = 5, Fo = 0.2, steps = 2000, exact = ballExact(Bi, Fo);
  const err = n => { const g = shells(rc * V, k, A, R, 3, n), dt = Fo * R * R / (k / rc) / steps; let T = new Float64Array(n).fill(1); for (let i = 0; i < steps; i++) ({ T } = shellStep(T, g.c, g.G, g.Gs, Bi * k / R * A, 0, dt)); return Math.abs(T[0] - exact); };
  const e = [4, 8, 16].map(err);
  assert.ok(e[0] > e[1] && e[1] > e[2], e.join(' ')); assert.ok(e[1] < 0.01, e.join(' '));
});

test('stand-ins: a ball for a cube, nearly a slab for a wide plate', () => {
  const c = standIn(1, 1, 1), p = standIn(100, 100, 1);
  assert.equal(c.p, 3); assert.ok(Math.abs(c.R - 4 / 3) < 1e-3, `cube stand-in radius ${c.R}`);
  assert.ok(p.p < 1.1 && Math.abs(p.R - 1) < 0.05, JSON.stringify(p));
});

test('a thick block of wood cools at the skin first, and its average is what at() reports', async () => {
  await RAPIER.init();
  const w = new SimWorld(RAPIER, validate(start), { gravity: 0, air: true }), H = new Heat(w, { speed: 200 }), b = w.add({ size: { x: 0.1, y: 0.1, z: 0.1 }, pos: { x: 0, y: 0, z: 0 }, mass: 4.8, material: 'wood' });
  H.set(b, 90); for (let i = 0; i < 30; i++) w.frame();
  const L = H.layers(b); assert.ok(L, 'block has shells');
  for (let i = 1; i < L.length; i++) assert.ok(L[i] < L[i - 1], 'warmest in the middle');
  assert.ok(H.skin(b) < L.at(-1) && L[0] - H.skin(b) > 5, `middle ${L[0]} skin ${H.skin(b)}`);
  assert.ok(H.at(b) < L[0] && H.at(b) > H.skin(b));
  w.free();
});

test('a small steel ball has almost no difference inside, like the old one-temperature model', async () => {
  await RAPIER.init();
  const w = new SimWorld(RAPIER, validate(start), { gravity: 0, air: true }), H = new Heat(w, { speed: 100 }), b = w.add({ size: 0.02, pos: { x: 0, y: 0, z: 0 }, mass: 0.26, material: 'steel' });
  H.set(b, 90); for (let i = 0; i < 60; i++) w.frame();
  const L = H.layers(b); assert.ok(L[0] - H.skin(b) < 0.01 * (90 - 20), `${L[0]} vs ${H.skin(b)}`); assert.ok(H.at(b) < 89);
  w.free();
});

test('late in cooling with a cold skin, a cube fades at the exact rate 3 (pi/2)^2 x diffusivity / half-width^2', () => {
  const L = 0.05, k = 40, rc = 3.6e6, f = standIn(L, L, L), g = shells(rc * 8 * L ** 3, k, f.A, f.R, f.p, 32), dt = 0.02 * L * L / (k / rc);
  let T = new Float64Array(32).fill(1); const mean = () => T.reduce((s, t, i) => s + g.c[i] * t, 0);
  for (let i = 0; i < 200; i++) ({ T } = shellStep(T, g.c, g.G, g.Gs, 1e9, 0, dt));
  const m0 = mean(); for (let i = 0; i < 20; i++) ({ T } = shellStep(T, g.c, g.G, g.Gs, 1e9, 0, dt));
  const rate = -Math.log(mean() / m0) / (20 * dt), exact = 3 * (Math.PI / 2) ** 2 * (k / rc) / L ** 2, euler = Math.log(1 + exact * dt) / dt; // the same rate after backward Euler steps
  assert.ok(Math.abs(rate / euler - 1) < 0.02, `${rate} vs ${euler}`);
});

test('two touching copper cubes share heat without losing or making any, in either order and with big steps', async () => {
  await RAPIER.init(); const glow = MATERIALS.copper.glow; MATERIALS.copper.glow = 0;
  try {
    for (const flip of [false, true]) for (const speed of [1, 1000]) {
      const w = new SimWorld(RAPIER, validate(start), { gravity: 0 }), H = new Heat(w, { speed }), s = { x: 0.01, y: 0.01, z: 0.01 }, mk = x => w.add({ size: s, pos: { x, y: 0, z: 0 }, mass: 0.0714, material: 'copper' });
      const made = [mk(-0.01), mk(0.01)], [a, b] = flip ? made.reverse() : made; H.set(a, 120); H.set(b, 20);
      for (let i = 0; i < 60; i++) w.frame();
      assert.ok(Math.abs(H.at(a) + H.at(b) - 140) < 1e-6, `flip ${flip} speed ${speed}: ${H.at(a)} + ${H.at(b)}`);
      assert.ok(H.at(a) > H.at(b) - 1e-9 && H.at(a) < 120 && H.at(b) > 20);
      w.free();
    }
  } finally { MATERIALS.copper.glow = glow; }
});

test('a thick block held by a bar keeps its shells; the bar pieces, even broken off, do not get any', async () => {
  await RAPIER.init();
  const w = new SimWorld(RAPIER, validate(start), { gravity: 0 }), H = new Heat(w), blk = w.add({ size: { x: 0.1, y: 0.1, z: 0.1 }, pos: { x: -0.1, y: 0, z: 0 }, mass: 4.8, material: 'wood' });
  const bar = w.bars.add({ from: [0, 0, 0], to: [0.5, 0, 0], width: 0.02, height: 0.02, material: 'steel', pieces: 5, a: { body: blk } });
  H.set(blk, 80); for (let i = 0; i < 3; i++) w.frame();
  assert.ok(H.layers(blk), 'the block has shells'); assert.ok(bar.bodies.every(o => !H.layers(o)), 'bar pieces have none');
  w.bars.links = w.bars.links.filter(l => l.b !== bar.bodies[4]); w.frame();
  assert.ok(!H.layers(bar.bodies[4]), 'a piece cut loose stays a bar piece');
  w.free();
});
