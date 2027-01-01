// Short thick bars bend by shear as well as by bending (Timoshenko); slender ones are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { validate } from '../engine/model.js';
import { thick } from '../reality/physics.js';
import { readFileSync } from 'node:fs';
const start = validate(JSON.parse(readFileSync(new URL('../model/start.json', import.meta.url))));

test('a stubby steel cantilever (length 3 times its depth) drops by bending plus shear, settling as pieces get finer', async () => {
  await RAPIER.init();
  const errs = [4, 8, 16].map(n => { const r = thick(RAPIER, start, { L: 0.3, h: 0.1, n }); assert.ok(!r.yielded); assert.ok(r.y > r.euler * 1.07, 'shear adds about 8% here'); return Math.abs(r.y / r.exact - 1); });
  assert.ok(errs[2] < 0.005 && errs[2] < errs[1] && errs[1] < errs[0], errs.join(' '));
});

test('a thick beam on pins loaded in the middle matches the exact answer with few pieces; a slender one is plain Euler', async () => {
  await RAPIER.init();
  const r = thick(RAPIER, start, { L: 0.4, h: 0.1, n: 5, pin: true }); assert.ok(Math.abs(r.y / r.exact - 1) < 0.002, `${r.y} ${r.exact}`);
  const s = thick(RAPIER, start, { L: 1, h: 0.02, n: 8 }); assert.ok(Math.abs(s.exact / s.euler - 1) < 0.002 && Math.abs(s.y / s.exact - 1) < 0.003, `${s.y} ${s.exact}`);
});
