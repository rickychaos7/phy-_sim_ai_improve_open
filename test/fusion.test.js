import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, reactivity, MACHINES, breeding, magnetFlux, SCALINGS, tungstenCooling } from '../fusion/tokamak.js';
import { Shrink, grade, chance, judge, operate, validate } from '../fusion/design.js';
import { readFileSync } from 'node:fs';
import { rng } from '../reality/tests.js';
const near = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} vs ${b}`);

test('D-T fusion rate matches the published Bosch-Hale table', () => { near(reactivity(10), 1.136e-22, 0.01, '10 keV'); near(reactivity(20), 4.33e-22, 0.01, '20 keV'); });
test('one SPARC-sized point checked by hand', () => {
  const r = analyse(MACHINES.SPARC.design, { blanket: 0.28, peakN: 1, peakT: 1 });
  near(r.volume, 20.77, 0.01, 'volume'); near(r.Bcoil, 12.2 * 1.85 / 1.0, 0.01, 'coil field');
  // (0.85 * 3.155e20 / 2)^2 * <sv>(7.3 keV) * 20.8 m^3 * 17.59 MeV
  near(r.fusion, (0.85 * 3.1537e20 / 2) ** 2 * reactivity(7.3) * 20.77 * 17.59 * 1.602e-19, 0.01, 'fusion');
});
test('published machines come out close', () => {
  for (const [name, m] of Object.entries(MACHINES)) { const r = analyse(m.design, m.assume); near(r.fusion, m.real.fusion, 0.15, `${name} fusion`); near(r.betaN, m.real.betaN, 0.2, `${name} pressure`); near(r.Q, m.real.Q, 0.45, `${name} Q`); if (m.real.tau) near(r.tau, m.real.tau, 0.25, `${name} confinement`); if (m.real.q95) near(r.q95, m.real.q95, 0.05, `${name} q95`); }
});
test('energy is conserved', () => { const r = analyse(MACHINES.ARC.design, MACHINES.ARC.assume); near(r.alpha + r.neutron, r.fusion, 1e-9, 'split'); near(r.alpha + r.heating, r.loss, 1e-9, 'balance'); assert.ok(r.net < r.gross && r.gross < r.heat); });
test('impossible machines are refused', () => {
  assert.throws(() => validate({ R: 1 })); assert.throws(() => validate({ ...MACHINES.ITER.design, magic: 1 }));
  for (const d of [{ R: 0.8, a: 0.2, kappa: 1.8, B: 12, I: 5, fG: 0.9, T: 10, be: 0.01, breed: 0.2, shield: 0.4 }, { ...MACHINES.ARC.design, B: 16, be: 0.01, breed: 0.2, shield: 0.4 }]) assert.equal(operate(d, 'plant'), null);
  assert.ok(!judge(null, { R: 0.8, a: 0.2, kappa: 1.8, B: 12, I: 5, fG: 0.9, T: 10, be: 0.01, breed: 0.2, shield: 0.4 }, 'plant', rng(1), 20).ok);
});
test('the search finds a design that works, and reliability is repeatable', () => {
  const s = new Shrink('plant', rng(4)); for (let i = 0; i < 300; i++) s.step();
  assert.ok(grade(s.best, 'plant').works); assert.equal(chance(s.best, 'plant', rng(2), 40), chance(s.best, 'plant', rng(2), 40));
});
test('breeding and magnet-dose formulas match the 3-D neutron runs', () => {
  const runs = readFileSync(new URL('../fusion/neutronics/results.jsonl', import.meta.url), 'utf8').trim().split('\n').map(JSON.parse).filter(r => r.material === 'w2b5');
  assert.ok(runs.length >= 17);
  for (const r of runs) { near(breeding(r.breeder, r.beryllium), r.tbr, 0.02, 'breeding'); const m = magnetFlux(r.R, r.a, r.breeder, r.shield) / r.flux; assert.ok(m > 0.75 && m < ((r.beryllium ?? 0.01) > 0.01 ? 2.2 : 1.25), `dose ${m}`); }
});
test('thin blankets are caught: too little fuel, or magnets that die early', () => {
  const d = { ...MACHINES.ARC.design, be: 0.01, breed: 0.25, shield: 0.45 }, bad = x => analyse({ ...d, ...x }).checks.filter(c => !c.ok).map(c => c.id);
  assert.ok(!bad({}).includes('tritium') && !bad({}).includes('magnetlife')); assert.ok(bad({ breed: 0.05 }).includes('tritium')); assert.ok(bad({ shield: 0.2 }).includes('magnetlife'));
});
test('confinement fits reproduce independently published predictions', () => {
  // ITER at 87 MW: 3.62 s and 3.07 s (Hall et al. 2026). SPARC at 29 MW: 0.77, 0.77 and 0.52 s (arXiv 2604.22728, table II).
  const tau = (k, I, B, n, P, R, d, ka, e) => { const [C, xI, xB, xn, xP, xR, xd, xk, xe, xM] = SCALINGS[k]; return C * I ** xI * B ** xB * n ** xn * P ** xP * R ** xR * (1 + d) ** xd * ka ** xk * e ** xe * 2.5 ** xM; };
  const iter = k => tau(k, 15, 5.3, 10.1, 87, 6.2, 0.48, 1.7, 0.32), sparc = k => tau(k, 8.7, 12.2, 31, 29, 1.85, 0.54, 1.75, 0.308);
  near(iter('IPB98'), 3.62, 0.02, 'ITER 98'); near(iter('ITPA20'), 3.07, 0.02, 'ITER 20'); near(sparc('IPB98'), 0.77, 0.02, 'SPARC 98'); near(sparc('ITPA20'), 0.77, 0.02, 'SPARC 20'); near(sparc('high-Z'), 0.52, 0.04, 'SPARC metal walls');
});
test('radiation is sensible', () => {
  // The tungsten curve must join smoothly where its pieces meet
  for (const t of [1.5, 4]) near(tungstenCooling(t - 1e-6), tungstenCooling(t + 1e-6), 0.1, 'join');
  const d = MACHINES.ITER.design, a = MACHINES.ITER.assume, clean = analyse(d, { ...a, tungsten: 0 }), dirty = analyse(d, { ...a, tungsten: 1e-4 });
  assert.ok(clean.radiation > 15 && clean.radiation < 60); assert.ok(dirty.radiation > clean.radiation * 2 && dirty.Q < clean.Q);
});
