import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { parse, compile, pretty } from '../engine/formula.js';
import { validate, LAWS } from '../engine/model.js';
import { SimWorld } from '../engine/world.js';
import { cleanScene, build, PRESETS } from '../engine/scene.js';
import { average, rng, realDrag, realLift, realSteel, TESTS } from '../reality/tests.js';
import { mutate, attempt, affected, Search } from '../improve/loop.js';
import { readModel } from '../improve/ai.js';
import { PHYSICS, check } from '../reality/physics.js';
import { Heat } from '../engine/heat.js';
import { Magnets } from '../engine/magnets.js';
import { readFileSync } from 'node:fs';
await R.init();
const start = JSON.parse(readFileSync(new URL('../model/start.json', import.meta.url)));
const f = (s, Re) => compile(parse(s))({ Re });

test('formulas calculate correctly', () => {
  assert.equal(f('1 + 2 * 3 ^ 2', 0), 19); assert.equal(f('-2 + Re', 5), 3); assert.equal(f('2 ^ -1', 0), 0.5); assert.equal(f('8 - 2 - 1', 0), 5);
  assert.equal(f('max(0.44, 24/Re)', 10), 2.4); assert.equal(f('1.5e-3 * Re', 1000), 1.5);
});
test('formulas cannot run code', () => {
  for (const s of ['process', 'constructor(1)', 'toString(1)', 'Re.x', 'a=>1', '(1', '1 1', '', '`x`', 'max(1)', '1+'.repeat(80) + '1']) assert.throws(() => parse(s), s);
});
test('changed formulas survive being printed and read back', () => {
  const q = rng(5); let m = validate(start), checked = 0;
  for (let i = 0; i < 600; i++) {
    let n; try { n = validate(mutate(m, q)); } catch { continue; }
    for (const [k, l] of Object.entries(LAWS)) { const t = parse(n[k], l.vars), at = { Re: 321, S: 0.2, v: 2 }, a = compile(t)(at), b = compile(parse(pretty(t), l.vars))(at); assert.ok(!Number.isFinite(a) || Math.abs(a - b) <= 2e-2 * Math.abs(a) + 1e-6, n[k]); checked++; }
    m = i % 25 ? n : validate(start);
  }
  assert.ok(checked > 500);
});
test('bad models are refused', () => {
  assert.throws(() => validate({ ...start, substeps: 99 })); assert.throws(() => validate({ ...start, hack: 1 }));
  assert.throws(() => validate({ ...start, substeps: 8, solverIterations: 16 })); assert.throws(() => validate(null));
});
const LAW = '24/Re + 2.6*(Re/5)/(1+(Re/5)^1.52) + 0.411*(Re/263000)^-7.94/(1+(Re/263000)^-8) + 0.25*(Re/1e6)/(1+Re/1e6)';
const TRUE = validate({ ...start, substeps: 4, drag: LAW, lift: 'min(1.5*S, 0.09+0.6*S)', steel: '0.95*(v/0.3)^-0.25' });
test('the reference laws match known values', () => {
  const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol * b, `${a} vs ${b}`);
  near(realDrag(1), 27, 0.1); near(realDrag(100), 1.09, 0.05); near(realDrag(1e5), 0.47, 0.12); assert.ok(realDrag(5e5) < 0.2); // standard drag curve
  near(realLift(0.2), 0.21, 1e-9); near(realSteel(0.3), 0.95, 1e-9); near(f(LAW, 4e5), realDrag(4e5), 1e-6);
});
test('knowing the real laws nearly aces every test', () => {
  const r = average(R, TRUE, [1, 2, 3]); for (const t of r.results) assert.ok(t.points > 70, `${t.name}: ${t.points}`);
  const q = rng(1); assert.ok(attempt(R, validate(start), TRUE, q).ok); assert.ok(!attempt(R, TRUE, validate(start), q).ok);
});
test('skipping unaffected tests never hides a change', () => {
  for (const law of Object.keys(LAWS)) { const b = { ...validate(start), [law]: '0.37' }, hit = affected(validate(start), b), a = average(R, validate(start), [5]).results, c = average(R, b, [5]).results; TESTS.forEach((t, i) => { if (!hit.includes(t)) assert.equal(a[i].error, c[i].error, `${law} ${t.id}`); }); }
});
test('the search improves the engine', () => {
  const s = new Search(R, validate(start), rng(3), { epoch: 25 }); for (let i = 0; i < 120; i++) s.step();
  assert.ok(average(R, s.best, [7, 8]).score > average(R, validate(start), [7, 8]).score + 3);
});
test('scores repeat exactly for the same seeds', () => assert.equal(average(R, start, [3, 4]).score, average(R, start, [3, 4]).score));
test('every preset builds and stays finite', () => {
  for (const [n, p] of Object.entries(PRESETS)) { const { sim, placed } = build(R, start, cleanScene(p)); for (let i = 0; i < 300; i++) sim.frame(); for (const { body } of placed) { const t = body.translation(); assert.ok(Math.hypot(t.x, t.y, t.z) < 110 && t.y > -0.5, n); } sim.free(); }
});
test('junk scenes and AI replies are handled', () => {
  assert.throws(() => cleanScene({})); const s = cleanScene({ things: [{ size: 'x', pos: [NaN, 1, 1e9] }], joints: [{ a: 'q', b: 'z' }] });
  assert.equal(s.joints.length, 0); assert.equal(s.things[0].pos[2], 60);
  assert.deepEqual(readModel('<think>{no}</think>Sure! ```json\n{"a":1}\n```'), { a: 1 });
});
test('spin lift matches a hand calculation', () => {
  // A baseball at 40 m/s with 200 rad/s of backspin: S = 0.0366*200/40 = 0.183, CL = 0.2,
  // so the upward push is 0.5*1.204*pi*0.0366^2*0.2*40^2 / 0.145 = 5.59 m/s^2, a bit over half of gravity.
  const w = new SimWorld(R, { ...validate(start), substeps: 8, lift: '0.2' }, { air: true, gravity: 0 });
  const b = w.add({ size: 0.0366, pos: { x: 0, y: 0, z: 0 }, vel: { x: 40, y: 0, z: 0 }, spin: { x: 0, y: 0, z: 200 }, mass: 0.145 });
  for (let i = 0; i < 6; i++) w.frame(); const v = b.linvel(); w.free();
  assert.ok(Math.abs(v.y / 0.1 - 5.59) < 0.08, String(v.y / 0.1));
  let seen; const x = new SimWorld(R, validate(start), { air: true }); x.law.lift = a => { seen = a.S; return 0; };
  x.add({ size: 0.0366, pos: { x: 0, y: 0, z: 0 }, vel: { x: 40, y: 0, z: 0 }, spin: { x: 0, y: 0, z: 200 }, mass: 0.145 }); x.frame(); x.free();
  assert.ok(Math.abs(seen - 0.183) < 0.002, String(seen));
});
test('wind carries a ball exactly as if the air were still and the ball moving', () => {
  const go = (vx, wx) => { const w = new SimWorld(R, TRUE, { air: true, wind: { x: wx, y: 0, z: 0 } }), b = w.add({ size: 0.05, pos: { x: 0, y: 0, z: 0 }, vel: { x: vx, y: 0, z: 0 }, mass: 0.02 }); for (let i = 0; i < 60; i++) w.frame(); const x = b.translation().x; w.free(); return x; };
  assert.ok(Math.abs(go(0, 10) - (go(-10, 0) + 10)) < 1e-3);
});
test('free fall is exact at any setting, because of the free-flight correction', () => {
  for (const [substeps, solverIterations] of [[1, 1], [1, 4], [3, 8]]) {
    const w = new SimWorld(R, { ...validate(start), substeps, solverIterations }), b = w.add({ size: 0.1, pos: { x: 0, y: 0, z: 0 } });
    for (let i = 0; i < 60; i++) w.frame(); const y = b.translation().y; w.free();
    assert.ok(Math.abs(y + 4.905) < 2e-3, `${substeps}/${solverIterations}: ${y}`);
  }
});
test('bending, heat, water, air and magnets agree with experiments, with trained and untrained settings', () => {
  const best = JSON.parse(readFileSync(new URL('../model/champion.json', import.meta.url)));
  for (const m of [best, start]) for (const one of PHYSICS) { if (m === start && one.name.includes('floating blocks')) continue; const r = check(R, m, one); assert.ok(r.error <= one.limit, `${one.name}: ${r.error}`); }
});
test('a strong beam holds a dropped weight and a hot one does not', () => {
  const { sim, placed, bars } = build(R, start, cleanScene(PRESETS['Hot steel'])), y = i => placed.filter(p => !p.thing.fixed)[i].body.translation().y;
  for (let i = 0; i < 600; i++) sim.frame(); assert.ok(y(0) > 2.8 && y(0) < 3.6, String(y(0))); assert.ok(y(1) < 1, String(y(1))); assert.ok(!sim.bars.broken); assert.equal(bars.length, 2); sim.free();
});
test('wood floats, and steel, glass and concrete sink', () => {
  const { sim, placed, water } = build(R, start, cleanScene(PRESETS['Float or sink'])); for (let i = 0; i < 500; i++) sim.frame();
  for (const { thing, body } of placed) { const y = body.translation().y; assert.ok(thing.material === 'wood' ? y > 1.5 && y < 2.05 : y < 0.4, `${thing.material} at ${y}`); }
  assert.ok(water.x.every(Number.isFinite)); sim.free();
});
test('magnets push each other equally and never create energy', () => {
  const w = new SimWorld(R, validate(start), { gravity: 0 }), M = new Magnets(w), a = w.add({ size: 0.02, pos: { x: 0, y: 0, z: 0 }, mass: 0.25 }), b = w.add({ size: 0.03, pos: { x: 0.1, y: 0.05, z: 0 }, mass: 0.8 }); M.magnet(a, 1.2); M.magnet(b, 1, [1, 0, 0]);
  for (let i = 0; i < 60; i++) w.frame(); const u = a.linvel(), v = b.linvel(); for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(u[k] * 0.25 + v[k] * 0.8) < 1e-4); w.free();
});
test('with no air, a warm thing can only glow', () => {
  const cool = air => { const w = new SimWorld(R, validate(start), { gravity: 0, air }), H = new Heat(w, { speed: 100 }), b = w.add({ size: 0.02, pos: { x: 0, y: 0, z: 0 }, mass: 0.26, material: 'steel' }); H.set(b, 90); for (let i = 0; i < 60; i++) w.frame(); const T = H.at(b); w.free(); return T; };
  assert.ok(cool(true) < cool(false)); assert.ok(cool(false) < 90);
});
test('strange bars, tanks and magnets in a scene are made safe', () => {
  const s = cleanScene({ things: [{ magnet: 1e9, charge: 'x', material: 'constructor', temp: 1e9, axis: [0, 0, 0] }], bars: [{ from: [0, 0, 0], to: [0, 0, 0] }, { from: [0, 1, 0], to: [1e9, 1, 0], pieces: 1e6, material: '__proto__', a: 'nobody' }], water: { size: [1e9, 'x', 3], depth: -5 }, ions: Array(500).fill({}), coils: [null, 7, {}], fans: 'no' });
  assert.equal(s.things[0].magnet, 1.4); assert.equal(s.things[0].charge, 0); assert.equal(s.things[0].material, undefined); assert.deepEqual(s.things[0].axis, [0, 1, 0]); assert.equal(s.bars.length, 1); assert.equal(s.bars[0].material, 'steel'); assert.equal(s.bars[0].a, null); assert.ok(s.bars[0].pieces <= 24);
  assert.equal(s.ions.length, 80); assert.equal(s.coils.length, 1); assert.equal(s.fans.length, 0); const { sim } = build(R, start, s); for (let i = 0; i < 20; i++) sim.frame(); sim.free();
});
