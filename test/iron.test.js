// Steel in a magnetic field: saturation, heat, and the energy books.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { SimWorld } from '../engine/world.js';
import { Heat } from '../engine/heat.js';
import { Magnets, MU0, IRON, ironJs, ironMoment, loopField } from '../engine/magnets.js';
import { validate } from '../engine/model.js';
import { readFileSync } from 'node:fs';
const start = validate(JSON.parse(readFileSync(new URL('../model/start.json', import.meta.url))));
const V = (x, y, z) => ({ x, y, z });

test('weak fields: unchanged easily-magnetised ball; strong fields: saturated at Js', () => {
  const r = 0.01, vol = 4 / 3 * Math.PI * r ** 3;
  const weak = ironMoment([0, 0.1, 0], r); assert.ok(Math.abs(weak[1] - 4 * Math.PI * r ** 3 / MU0 * 0.1) < 1e-12 * weak[1]);
  for (const b of [1, 5, 20]) { const m = ironMoment([b * 0.6, 0, b * 0.8], r); assert.ok(Math.abs(Math.hypot(...m) - ironJs(20) * vol / MU0) < 1e-9 * Math.hypot(...m)); assert.ok(Math.abs(m[0] / m[2] - 0.75) < 1e-12); }
  assert.ok(Math.abs(ironJs(25) - 2.15) < 1e-9);
});

test('hot steel: Weiss law falls towards the Curie point and is zero past 770 °C', () => {
  let last = Infinity; for (const T of [25, 200, 400, 600, 700, 760]) { const j = ironJs(T); assert.ok(j < last && j > 0, `${T}: ${j}`); last = j; }
  assert.equal(ironJs(770), 0); assert.equal(ironJs(900), 0);
  // Mean-field spin 1/2 at T / Tc = 0.5 gives j = 0.957 (tanh(2 j) = j), so Js there is 2.15 x 0.957 / j(25 °C).
  const t = 0.5 * (770 + 273.15) - 273.15; let j = 1; for (let i = 0; i < 200; i++) j = Math.tanh(2 * j);
  let j25 = 1; for (let i = 0; i < 200; i++) j25 = Math.tanh(j25 * (770 + 273.15) / (25 + 273.15));
  assert.ok(Math.abs(j - 0.9575) < 1e-3); assert.ok(Math.abs(ironJs(t) / ironJs(25) - j / j25) < 1e-6);
});

test('the pull is conservative: work along the axis equals the drop of the stored-energy function, across saturation', () => {
  // W(B) = 3 V B^2 / (2 mu0) below B* = Js / 3, then + Js V (B - B*) / mu0; force = dW/dz along the axis.
  const a = 1, I = 2e6, r = 0.005, vol = 4 / 3 * Math.PI * r ** 3, Js = ironJs(20), Bs = Js / 3;
  const B = z => loopField([0, 0, 0], [0, 1, 0], a, I, [0, z, 0])[1];
  const W = b => b < Bs ? 3 * vol * b * b / (2 * MU0) : 3 * vol * Bs * Bs / (2 * MU0) + Js * vol * (b - Bs) / MU0;
  const F = z => { const m = ironMoment([0, B(z), 0], r), h = 1e-5; return m[1] * (B(z + h) - B(z - h)) / (2 * h); };
  const z1 = 4, z2 = 0.3; assert.ok(B(z1) < Bs && B(z2) > Bs); // starts unsaturated, ends saturated
  let work = 0; const n = 4000; for (let i = 0; i < n; i++) { const z = z1 + (z2 - z1) * (i + 0.5) / n; work += F(z) * (z2 - z1) / n; }
  assert.ok(Math.abs(work - (W(B(z2)) - W(B(z1)))) < 1e-4 * W(B(z2)), `${work} against ${W(B(z2)) - W(B(z1))}`);
});

test('a ball past the Curie point is not pulled; a hot one is pulled less', async () => {
  await RAPIER.init();
  const pull = T => { const w = new SimWorld(RAPIER, start, { gravity: 0 }), H = new Heat(w), M = new Magnets(w); M.coil({ pos: [0, 0, 0], radius: 2, current: 20 / MU0 });
    const b = w.add({ size: 0.01, pos: V(0, 3, 0), mass: 0.0327, material: 'steel' }); M.steel(b); H.set(b, T); w.frame(); const v = -b.linvel().y; w.free(); return v; };
  const cold = pull(20), hot = pull(600), past = pull(850);
  assert.ok(cold > 0.5, `${cold}`); assert.ok(Math.abs(hot / cold - ironJs(600) / ironJs(20)) < 0.02, `${hot / cold}`); assert.ok(Math.abs(past) < 1e-6 * cold, `${past}`);
});

test('the pull on steel is split half before and half after each step, so the error falls quickly as steps get shorter', async () => {
  await RAPIER.init();
  const { ironPull } = await import('../reality/physics.js');
  const base = JSON.parse(readFileSync(new URL('../model/start.json', import.meta.url)));
  const err = n => { const p = ironPull(RAPIER, { ...base, substeps: n }); return Math.max(...p.map(([a, b]) => Math.abs(a / b - 1))); };
  const e1 = err(1), e2 = err(2), e4 = err(4);
  assert.ok(e1 < 0.005 && e2 < e1 / 3 && e4 < e2 / 2, `${e1} ${e2} ${e4}`);
});
