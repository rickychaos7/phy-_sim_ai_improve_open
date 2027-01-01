// Water rubbing on the tank's floor and walls (law of the wall): the law itself, that it only slows water,
// and that the collapsing-wall answer settles as the cells get finer.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { SimWorld } from '../engine/world.js';
import { Water } from '../engine/water.js';
import { validate } from '../engine/model.js';
import { readFileSync } from 'node:fs';
const start = validate(JSON.parse(readFileSync(new URL('../model/start.json', import.meta.url))));

const tank = walls => { const w = new SimWorld(RAPIER, start); return [w, new Water(w, { box: [0, 0, 0, 1, 0.5, 0.05], cell: 0.05, fill: [[0, 0, 0, 0.5, 0.2, 0.05]], walls })]; };

test('the floor law: thin slow films follow the viscous law, thick fast water the depth-averaged log law', async () => {
  await RAPIER.init(); const [w, W] = tank(true), nu = 1e-6, K = 0.41, dt = 1e-4;
  // a 1 mm film at 1 mm/s: uf^2 = 3 nu U / D
  const kept = W.slip(0.001, 0.001, dt), f2 = 3 * nu * 0.001 / 0.001; assert.ok(Math.abs((1 - kept) / (dt * f2 / (0.001 * 0.001)) - 1) < 1e-3, String(kept));
  // 5 cm of water at 1 m/s: find uf from U = uf / K (ln(D uf / (0.11 nu)) - 1) by bisection, then compare
  let a = 1e-6, b = 1; for (let i = 0; i < 200; i++) { const f = (a + b) / 2; if (f / K * (Math.log(0.05 * f / (0.11 * nu)) - 1) > 1) b = f; else a = f; }
  const uf = (a + b) / 2, lost = 1 - W.slip(1, 0.05, dt); assert.ok(Math.abs(lost / (dt * uf * uf / 0.05) - 1) < 1e-3, `${lost}`);
  assert.ok(uf > 0.03 && uf < 0.06, String(uf)); // a few percent of the speed, as for smooth channels
  // a huge step stops the water but never turns it round
  const k = W.slip(1, 0.001, 1e3); assert.ok(k >= 0 && k < 0.01, String(k)); w.free();
});

test('friction only takes speed away, and the lost motion warms the water', async () => {
  await RAPIER.init(); const run = walls => { const [w, W] = tank(walls); for (let i = 0; i < 12; i++) w.frame(); let x = 0; for (let i = 0; i < W.n; i++) x = Math.max(x, W.x[i * 3]); const r = [x, W.rubbed, W.T]; w.free(); return r; };
  const [x0, h0, T0] = run(false), [x1, h1, T1] = run(true);
  assert.ok(x1 < x0, `${x1} vs ${x0}`); assert.equal(h0, 0); assert.ok(h1 > 0 && T1 > T0, `${h1} ${T1}`);
});

test('collapsing wall of water: the front speed settles as cells get finer', async () => {
  await RAPIER.init(); const H = 0.3, T = Math.sqrt(H / 9.81);
  const speed = c => { const w = new SimWorld(RAPIER, start), W = new Water(w, { box: [0, 0, 0, 1.61, 0.6, c], cell: c, fill: [[0, 0, 0, 0.6, H, c]] }), at = [];
    while (w.time < T * 2.4) { w.frame(); const x = []; for (let i = 0; i < W.n; i++) x.push(W.x[i * 3]); x.sort((a, b) => b - a); if (w.time > T && x[4] < 1.55) at.push([w.time, x[4]]); }
    const a = at[0], b = at.at(-1); w.free(); return (b[1] - a[1]) / (b[0] - a[0]) / Math.sqrt(9.81 * H); };
  const s15 = speed(0.015), s10 = speed(0.01); assert.ok(Math.abs(s15 / s10 - 1) < 0.02, `${s15} vs ${s10}`);
});
