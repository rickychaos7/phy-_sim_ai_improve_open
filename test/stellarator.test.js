import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, chance } from '../fusion/stellarator/plant.js';
import { rng } from '../reality/tests.js';
const read = f => JSON.parse(readFileSync(new URL(`../fusion/stellarator/${f}`, import.meta.url))), near = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} vs ${b}`);
const sets = read('magnets.json'), best = read('champion.json'), magnet = sets.find(m => m.id === best.magnet);

test('agrees with the PROCESS stellarator example', () => {
  const r = analyse({ R: 26.68, B: 4.69, n: 1.734, T: 5.67, breed: 0.3, be: 0.03, shield: 0.4 }, magnet, { a: 2.167, shape: { twist: 1 }, H: 1.054 });
  near(r.fusion, 2973, 0.1, 'fusion'); near(r.tau, 3.04, 0.1, 'confinement'); near(r.beta, 4, 0.05, 'pressure');
});
test('the best stellarator passes, and its published chance is repeatable', () => { assert.ok(analyse(best.design, magnet).works); near(chance(best.design, magnet, rng(3), 1000), best.chance, 0.08, 'chance'); });
test('leaky magnets and weak steel are refused', () => {
  assert.ok(!analyse(best.design, { ...magnet, lost: 0.2 }).works); assert.ok(!analyse(best.design, magnet, { steel: 6 }).works);
});
test('magnet sets optimised for less stored energy store less, and the steel stress test bites', () => {
  const low = sets.filter(m => m.energyWeight > 0);
  assert.ok(low.length > 0, 'low-energy sets are listed');
  const parent = sets.find(m => m.id === 'QH-5-0.13-3.2-r'), at = (m, r) => m.energy[0] - m.energy[1] * Math.log(r);
  for (const m of low) assert.ok(at(m, 0.03) < at(parent, 0.03), `${m.id} stores less than the set it started from`);
  assert.ok(chance(best.design, magnet, rng(3), 300, 1.5) < chance(best.design, magnet, rng(3), 300), 'more steel lowers the chance');
});
test('magnet steel is never less than the calculated minimum', () => {
  const r = analyse(best.design, magnet), [least, bending] = r.steelTonnes;
  near(least, magnet.frame.total * r.energy / 660e6 * 7.8, 0.001, 'tonnes'); assert.ok(least > r.energy / 660e6 * 7.8 && bending === 2 * least);
});
test('width includes how far the magnets swing out', () => {
  const r = analyse(best.design, magnet), coils = read('shapes.json').coils[magnet.id]; let far = 0;
  for (const c of coils) for (let i = 0; i < c.length; i += 3) far = Math.max(far, Math.hypot(c[i], c[i + 1]));
  assert.ok(r.width >= 2 * far * best.design.R);
});
test('every magnet set lists how far its coils swing out, matching its saved coil shapes', () => {
  const coils = read('shapes.json').coils;
  for (const m of sets) {
    if (!coils[m.id]) continue; let far = 0;
    for (const c of coils[m.id]) for (let i = 0; i < c.length; i += 3) far = Math.max(far, Math.hypot(c[i], c[i + 1]));
    assert.ok(m.reach >= far - 0.002 && m.reach <= far + 0.02, `${m.id}: reach ${m.reach} vs coil points ${far}`);
  }
});
test('the full-pressure plasma shape (QH5) has its own size and twist, and still faces the 4% pressure limit', async () => {
  const { SHAPE, SLIMITS } = await import('../fusion/stellarator/plant.js');
  const full = sets.filter(m => m.shape === 'QH5');
  assert.ok(full.length > 0 && SHAPE.QH5, 'full-pressure sets are listed with a shape');
  assert.ok(full.every(m => m.lost >= 0 && m.lost <= 1 && m.particles > 0), 'fast-helium loss measured for each');
  assert.equal(SLIMITS.beta, 4);
  const d = { R: 14, B: 5, n: 1.5, T: 8, breed: 0.4, be: 0.03, shield: 0.4 }, m = full[0];
  near(analyse(d, m).a, 14 / 6.55, 1e-9, 'minor radius');
  assert.ok(analyse(d, m).volume > analyse(d, { ...m, shape: 'QH' }).volume, 'fatter plasma than QH at the same ring size');
});

test('the published stellarator carries its stability result, and it matches the DESC runs', () => {
  const runs = readFileSync(new URL('../fusion/stellarator/stability.jsonl', import.meta.url), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const qh = runs.filter(r => r.wout.includes('LandremanPaul2021_QH') && r.res && Math.abs(r.beta - 0.04) < 0.003);
  assert.ok(qh.length >= 3, 'DESC solved the champion plasma shape at 4% pressure');
  const stable = qh.every(r => r.unstable_share === 0);
  assert.equal(best.checks.mercier_stable, stable, 'champion.json reports the Mercier result honestly');
  const w7x = runs.find(r => r.wout.includes('W7-X') && r.vmec_DMerc);
  assert.ok(w7x.D_Mercier.every(x => x > 0), 'W7-X, built to pass, passes');
});

test('the champion reports its ballooning result, and the ballooning runs pass their own sanity checks', () => {
  const runs = readFileSync(new URL('../fusion/stellarator/ballooning.jsonl', import.meta.url), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const vacuum = runs.find(r => r.beta === 0), qh = runs.find(r => (r.file || '').includes('LandremanPaul2021_QH') && Math.abs(r.beta - 0.04) < 0.002);
  assert.ok(vacuum && vacuum.max_lambda.every(l => l < 0), 'with no pressure nothing drives ballooning, so every surface is stable');
  assert.ok(qh, 'the champion plasma shape was tested at 4% pressure');
  assert.equal(best.checks.ballooning_stable, qh.unstable.length === 0, 'champion.json reports the ballooning result honestly');
});

test('a reshaped plasma counts as stable only when a finer DESC run and VMEC++ both agree', () => {
  const rows = readFileSync(new URL('../fusion/stellarator/stable_qh.jsonl', import.meta.url), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const runs = rows.filter(r => r.name), checks = rows.filter(r => r.check);
  assert.ok(runs.length >= 2 && checks.length >= 2, 'optimisation runs and independent checks recorded');
  for (const r of runs) {
    assert.equal(r.before.unstable_share, 1, 'the starting QH shape fails everywhere');
    assert.ok(Math.abs(r.after.beta - 0.04) < 0.002, 'compared at the same 4% pressure');
    const mine = checks.filter(c => c.check === r.name), confirmed = mine.some(c => c.code === 'DESC' && c.res >= 10 && c.unstable_share === 0) && mine.some(c => c.code === 'VMEC++' && c.unstable_share === 0);
    const claim = readFileSync(new URL('../fusion/stellarator/README.md', import.meta.url), 'utf8').includes(`${r.name}: confirmed stable`);
    assert.equal(claim, confirmed, `${r.name}: README claims stability only if both checks pass`);
  }
  assert.equal(best.checks.mercier_stable, false, 'no coils have been made for a confirmed shape yet, so the champion keeps its warning');
});

test('the ballooning reshape (qh_b8) is recorded with its second-code check, and counts as stable only if both codes agree', () => {
  const runs = readFileSync(new URL('../fusion/stellarator/ballooning.jsonl', import.meta.url), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const opt = runs.find(r => r.name === 'qh_b8'), chk = runs.find(r => r.check === 'qh_b8' && /balloon_vmec/.test(r.code) && !r.unreliable);
  assert.ok(opt && chk, 'optimisation and VMEC++ check (read straight from VMEC, no refit) both recorded');
  assert.ok(opt.after.unstable_share === 0, 'Mercier stays passed in DESC');
  assert.ok(Math.abs(opt.after.beta - 0.04) < 0.002 && Math.abs(opt.after.aspect - opt.before.aspect) < 0.05, 'same pressure and aspect ratio');
  const stable = opt.after.ballooning.unstable.length === 0 && chk.unstable.length === 0;
  assert.equal(stable, false, 'not yet ballooning-stable: update README and champion.json if this changes');
  assert.ok(opt.after.ballooning.max_lambda.at(-1) < opt.before.ballooning.max_lambda.at(-1), 'DESC: edge growth reduced');
});

test('ballooning read straight from VMEC (balloon_vmec.py) agrees with DESC on the same plasma, and refitted results are flagged', () => {
  const runs = readFileSync(new URL('../fusion/stellarator/ballooning.jsonl', import.meta.url), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const direct = runs.filter(r => /balloon_vmec/.test(r.code || ''));
  const vac = direct.find(r => r.beta === 0); assert.ok(vac && vac.max_lambda.every(l => l < 0), 'no pressure: stable');
  const w7x = direct.find(r => (r.file || '').includes('W7-X') && Math.abs(r.beta - 0.045) < 0.002); assert.ok(w7x && w7x.unstable.length === 0, 'W7-X at 4.5% (built to be stable, COBRA threshold about 5%) is stable');
  const solver = direct.find(r => r.check === 'solver'); // same DESC equilibrium, two solvers
  solver.max_lambda.forEach((l, i) => { const d = solver.desc_lambda[i]; if (Math.abs(d) > 2e-4) { assert.equal(l > 0, d > 0, `sign at rho ${solver.rho[i]}`); assert.ok(l / d > 0.5 && l / d < 2, `size at rho ${solver.rho[i]}`); } });
  const r101 = direct.find(r => r.check === 'qh_r8' && /ns 101/.test(r.code)), r201 = direct.find(r => r.check === 'qh_r8' && /ns 201/.test(r.code));
  r201.max_lambda.forEach((l, i) => { if (Math.abs(l) > 1e-4) assert.ok(Math.abs(l / r101.max_lambda[i] - 1) < 0.05, 'settled in VMEC radial grid'); });
  for (const r of runs) if (r.code === 'VMEC++ then DESC ballooning') assert.ok(r.unreliable, 'refitted VMEC results must carry the warning');
});
