// Heat makes bars longer: the law itself, free growth, the push of a held bar, and buckling (Euler), finer pieces closer.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { expansion, copperAlpha } from '../engine/materials.js';
import { SimWorld } from '../engine/world.js';
import { validate } from '../engine/model.js';
import { bow } from '../reality/physics.js';
import { cleanScene, build } from '../engine/scene.js';
import { readFileSync } from 'node:fs';
const start = validate(JSON.parse(readFileSync(new URL('../model/start.json', import.meta.url))));
const V = (x, y, z) => ({ x, y, z });

test('the expansion laws: zero at 20 °C, steel joins up at 750 and 860 °C, copper slope matches the NIST fit', () => {
  for (const m of ['steel', 'copper']) assert.ok(Math.abs(expansion(m, 20)) < 1e-9, m);
  assert.ok(Math.abs(expansion('steel', 749.999) - expansion('steel', 750.001)) < 2e-5); assert.ok(Math.abs(expansion('steel', 859.999) - expansion('steel', 860.001)) < 1e-6);
  assert.ok(Math.abs((expansion('steel', 101) - expansion('steel', 99)) / 2 - (1.2e-5 + 0.8e-8 * 100)) < 1e-9); // slope of the EN 1993-1-2 formula
  const K = 150, slope = (expansion('copper', K - 273.15 + 1) - expansion('copper', K - 273.15 - 1)) / 2; assert.ok(Math.abs(slope / copperAlpha(K) - 1) < 0.01, `${slope} vs ${copperAlpha(K)}`);
  assert.ok(expansion('copper', -269) < -0.003 && expansion('copper', -269) > -0.0035, String(expansion('copper', -269))); // a copper magnet winding shrinks about 0.3% when cooled to 4 K
  assert.equal(expansion('wood', 500), 0); // no law looked up yet
});

test('a free steel bar warmed to 600 °C and a copper bar cooled to -196 °C change length by exactly the law', async () => {
  await RAPIER.init();
  for (const [material, T] of [['steel', 600], ['copper', -196]]) {
    const w = new SimWorld(RAPIER, start, { gravity: 0 }); let t = 20; w.heat = { at: () => t };
    const fix = w.add({ size: V(0.05, 0.05, 0.05), pos: V(-0.05, 0, 0), fixed: true }), b = w.bars.add({ from: [0, 0, 0], to: [1, 0, 0], width: 0.05, height: 0.05, pieces: 10, material, a: { body: fix } }), tip = b.bodies[9], x0 = tip.translation().x;
    for (let i = 0; i < 240; i++) { t = 20 + (T - 20) * Math.min(1, i / 120); w.frame(); }
    const grew = (tip.translation().x - x0) / 0.95; w.free(); assert.ok(Math.abs(grew / expansion(material, T) - 1) < 1e-3, `${material}: ${grew}`);
  }
});

test('a buckling bar on pins comes closer to Euler with finer pieces', async () => {
  await RAPIER.init();
  const err = n => Math.max(...bow(RAPIER, start, n).map(([a, b]) => Math.abs(a / b - 1))), e8 = err(8), e16 = err(16);
  assert.ok(e16 < e8 && e16 < 0.012, `${e8} ${e16}`);
});

test('a bar made hot in a scene starts unstrained, and shrinks as it cools', async () => {
  await RAPIER.init();
  const scene = cleanScene({ things: [{ id: 'a', size: [0.2, 0.2, 0.2], pos: [-0.1, 1, 0], fixed: true }], bars: [{ from: [0, 1, 0], to: [1, 1, 0], width: 0.05, height: 0.05, material: 'steel', pieces: 8, a: 'a', temp: 600 }], gravity: 0 });
  const { sim, bars, heat } = build(RAPIER, start, scene), tip = bars[0].bodies[7], x0 = tip.translation().x;
  sim.frame(); assert.ok(Math.max(...bars[0].links.map(l => Math.abs(l.N))) < 1, 'no push at the start');
  for (let i = 0; i < 240; i++) { const T = 600 - 580 * Math.min(1, i / 120); bars[0].bodies.forEach(o => heat.set(o, T)); sim.frame(); } // cooled over two seconds
  const shrink = (x0 - tip.translation().x) / 0.9375, want = 1 - 1 / (1 + expansion('steel', 600)); sim.free();
  assert.ok(Math.abs(shrink / want - 1) < 0.05, `${shrink} vs ${want}`);
});

test('stainless steel follows the NIST 304 fits: shrinks 0.280% to 77 K and 0.300% to 4 K, stiffer when cold, not magnetic', async () => {
  const { stainlessStiffness, MATERIALS } = await import('../engine/materials.js');
  assert.ok(Math.abs(expansion('stainless', 20)) < 1e-9);
  // hand values from the NIST polynomial: 1e5 strain at 77 K is -279.89, at 293.15 K +0.305, flat at -300.04 below 23 K
  assert.ok(Math.abs(expansion('stainless', 77 - 273.15) - (-279.89e-5 - 0.305e-5)) < 2e-7, String(expansion('stainless', -196.15)));
  assert.ok(Math.abs(expansion('stainless', -269) - (-300.04e-5 - 0.305e-5)) < 2e-7, String(expansion('stainless', -269)));
  assert.ok(Math.abs(expansion('stainless', 23.001 - 273.15) - expansion('stainless', 22.999 - 273.15)) < 1e-7); // the fit joins its flat part at 23 K
  assert.ok(expansion('stainless', 100) > 0 && Math.abs(expansion('stainless', 26.85 + 1) - expansion('stainless', 26.85) - 1.542e-5) < 3e-7); // carried on at its 300 K slope, b + 2cT + 3dT² + 4eT³ = 1.542e-5 per K
  assert.ok(Math.abs(stainlessStiffness(77 - 273.15) * 199.52 - 214.41) < 0.05 && Math.abs(stainlessStiffness(-268.15) * 199.52 - 210.18) < 0.05); // NIST modulus, GPa
  assert.equal(stainlessStiffness(300), 1); assert.ok(!MATERIALS.stainless.iron);
});

test('a free stainless bar cooled to -269 °C shrinks by exactly the law', async () => {
  await RAPIER.init();
  const w = new SimWorld(RAPIER, start, { gravity: 0 }); let t = 20; w.heat = { at: () => t };
  const fix = w.add({ size: V(0.05, 0.05, 0.05), pos: V(-0.05, 0, 0), fixed: true }), b = w.bars.add({ from: [0, 0, 0], to: [1, 0, 0], width: 0.05, height: 0.05, pieces: 10, material: 'stainless', a: { body: fix } }), tip = b.bodies[9], x0 = tip.translation().x;
  for (let i = 0; i < 240; i++) { t = 20 - 289 * Math.min(1, i / 120); w.frame(); }
  const grew = (tip.translation().x - x0) / 0.95; w.free(); assert.ok(Math.abs(grew / expansion('stainless', -269) - 1) < 1e-3, String(grew));
});
