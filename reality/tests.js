// The scoreboard. Each test makes up a fresh situation from a random seed,
// works out what really happens from textbook physics, runs our engine on the
// same situation, and returns the relative error (0 = perfect). `uses` lists the
// laws a test depends on, so a change to one law only reruns the tests it affects.
import { SimWorld, FRAME, G, AIR } from '../engine/world.js';

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return (lo = 0, hi = 1) => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return lo + (hi - lo) * (((t ^ t >>> 14) >>> 0) / 4294967296); };
}
// Runge-Kutta 4: the high-accuracy reference where there is no simple formula
export function rk4(f, y, time, n) {
  const h = time / n, at = (a, b, s) => a.map((v, i) => v + b[i] * s);
  for (let i = 0; i < n; i++) { const a = f(y), b = f(at(y, a, h / 2)), c = f(at(y, b, h / 2)), d = f(at(y, c, h)); y = y.map((v, j) => v + h / 6 * (a[j] + 2 * b[j] + 2 * c[j] + d[j])); }
  return y;
}
// Drag on a smooth sphere. Morrison's (2013) fit to measurements, for Re below
// 1,000,000. It includes the "drag crisis" near Re 300,000, where drag suddenly drops.
export const realDrag = Re => 24 / Re + 2.6 * (Re / 5) / (1 + (Re / 5) ** 1.52)
  + 0.411 * (Re / 2.63e5) ** -7.94 / (1 + (Re / 2.63e5) ** -8) + 0.25 * (Re / 1e6) / (1 + Re / 1e6);
// Lift on a spinning baseball. Sawicki, Hubbard and Stronge's fit, which Nathan et
// al. (arXiv physics/0605041) measured and confirmed for S below 0.3.
export const realLift = S => S < 0.1 ? 1.5 * S : 0.09 + 0.6 * S;
// Speed kept by a stainless steel ball hitting steel, above 0.3 m/s (arXiv cond-mat/0502172, eq. 1).
export const realSteel = v => 0.95 * (v / 0.3) ** -0.25;

const V = (x, y, z) => ({ x, y, z });
const tilt = a => ({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) });
const frames = s => Math.round(s / FRAME);
const run = (w, n) => { for (let i = 0; i < n; i++) w.frame(); };
const floor = (w, o) => w.add({ size: V(100, 1, 100), pos: V(0, -1, 0), fixed: true, ...o });

const cache = new Map(); // the right answers do not depend on the model
const once = (key, f) => { if (!cache.has(key)) { if (cache.size > 4000) cache.clear(); cache.set(key, f()); } return cache.get(key); };
function realFlight({ r, mass, vel, spin = [0, 0, 0], wind = [0, 0, 0], n }) {
  const k = 0.5 * AIR.density * Math.PI * r * r / mass, [p, q, w] = spin;
  return once([r, mass, ...vel, ...spin, ...wind, n].join(), () => rk4(([, , , a, b, c]) => {
    const x = a - wind[0], y = b - wind[1], z = c - wind[2], s = Math.hypot(x, y, z) || 1e-9;
    const lx = q * z - w * y, ly = w * x - p * z, lz = p * y - q * x, l = Math.hypot(lx, ly, lz);
    const d = k * realDrag(AIR.density * s * 2 * r / AIR.viscosity) * s, m = l > 1e-9 ? k * realLift(r * l / (s * s)) * s * s / l : 0;
    return [a, b, c, m * lx - d * x, m * ly - G - d * y, m * lz - d * z];
  }, [0, 0, 0, ...vel], n * FRAME, 600));
}
function flight(R, m, f) { // error = miss distance / distance travelled
  f = { mass: f.density * 4 / 3 * Math.PI * f.r ** 3, spin: [0, 0, 0], wind: [0, 0, 0], ...f };
  const real = realFlight(f), w = new SimWorld(R, m, { air: true, wind: V(...f.wind) });
  const b = w.add({ size: f.r, pos: V(0, 0, 0), vel: V(...f.vel), spin: V(...f.spin), mass: f.mass }); run(w, f.n);
  const p = b.translation(); w.free();
  const miss = Math.hypot(p.x - real[0], p.y - real[1], p.z - real[2]);
  if (!f.break) return miss / Math.hypot(real[0], real[1], real[2]);
  const plain = realFlight({ ...f, spin: [0, 0, 0] }); // for curveballs: miss / how far the spin moved it
  return miss / Math.hypot(real[0] - plain[0], real[1] - plain[1], real[2] - plain[2]);
}
function slope(R, m, q, ball) {
  const angle = q(0.25, 0.6), mu = ball ? 0.9 : q(0.05, 0.2), n = frames(1), r = q(0.15, 0.4);
  const w = new SimWorld(R, m), nx = -Math.sin(angle), ny = Math.cos(angle);
  w.add({ size: V(60, 1, 5), pos: V(-nx, -ny, 0), rot: tilt(angle), fixed: true, friction: mu });
  const b = w.add({ size: ball ? r : V(r, r, r), pos: V(nx * r, ny * r, 0), rot: tilt(angle), friction: mu });
  run(w, n);
  const p = b.translation(), t = n * FRAME; w.free();
  const moved = Math.hypot(p.x - nx * r, p.y - ny * r);
  const a = ball ? 5 / 7 * G * Math.sin(angle) : G * (Math.sin(angle) - mu * Math.cos(angle));
  return Math.abs(moved - a * t * t / 2) / (a * t * t / 2);
}

export const TESTS = [
  { id: 'fall', name: 'Falling in a vacuum', rule: 'y = ½gt²', run(R, m, q) {
    const n = frames(q(0.5, 2)), t = n * FRAME, w = new SimWorld(R, m);
    const b = w.add({ size: 0.1, pos: V(0, 0, 0) }); run(w, n);
    const y = -b.translation().y, real = G * t * t / 2; w.free(); return Math.abs(y - real) / real; } },
  { id: 'throw', name: 'Thrown ball in air', rule: 'measured sphere drag', uses: ['drag'], run: (R, m, q) =>
    flight(R, m, { r: q(0.018, 0.037), density: q(90, 750), vel: [q(10, 34), q(5, 18), 0], n: frames(q(1, 2.2)) }) },
  { id: 'bead', name: 'Tiny bead falling in air', rule: 'measured sphere drag', uses: ['drag'], run: (R, m, q) =>
    flight(R, m, { r: Math.exp(q(Math.log(0.00004), Math.log(0.001))), density: q(900, 2500), vel: [0, 0, 0], n: frames(q(0.6, 1.5)) }) },
  { id: 'fast', name: 'Big ball at high speed', rule: 'drag crisis', uses: ['drag'], run: (R, m, q) =>
    flight(R, m, { r: q(0.05, 0.13), density: q(60, 200), vel: [q(22, 42), q(4, 14), 0], n: frames(q(0.8, 1.6)) }) },
  { id: 'wind', name: 'Light ball in a crosswind', rule: 'measured sphere drag', uses: ['drag'], run: (R, m, q) =>
    flight(R, m, { r: q(0.018, 0.06), density: q(60, 200), vel: [q(4, 16), q(4, 12), 0], wind: [q(-6, 6), 0, q(3, 12)], n: frames(q(0.8, 1.8)) }) },
  { id: 'curve', name: 'Curveball', rule: 'measured lift from spin', uses: ['drag', 'lift'], run(R, m, q) {
    const v = q(26, 42), S = q(0.12, 0.3), a = q(0, 2 * Math.PI), o = S * v / 0.0366;
    return flight(R, m, { r: 0.0366, mass: 0.145, vel: [v, q(-1, 3), 0], spin: [0, o * Math.sin(a), o * Math.cos(a)], n: frames(q(0.5, 0.9)), break: true }); } },
  { id: 'pendulum', name: 'Pendulum swing', rule: "θ'' = −(g/L) sin θ", run(R, m, q) {
    const L = q(0.6, 2), a0 = q(0.4, 1.4), r = 0.1, n = frames(q(2, 4)), Le = L + 0.4 * r * r / L;
    const w = new SimWorld(R, m), pin = w.add({ size: 0.02, pos: V(0, 0, 0), fixed: true });
    const b = w.add({ size: r, pos: V(Math.sin(a0) * L, -Math.cos(a0) * L, 0), rot: tilt(a0) });
    w.world.createImpulseJoint(R.JointData.spherical(V(0, 0, 0), V(0, L, 0)), pin, b, true);
    run(w, n); const p = b.translation(); w.free();
    const real = rk4(([a, s]) => [s, -G / Le * Math.sin(a)], [a0, 0], n * FRAME, 2000)[0];
    return Math.hypot(p.x - Math.sin(real) * L, p.y + Math.cos(real) * L) / (L * a0); } },
  { id: 'slide', name: 'Box sliding down a ramp', rule: 'a = g(sin θ − μ cos θ)', run: (R, m, q) => slope(R, m, q, false) },
  { id: 'roll', name: 'Ball rolling down a ramp', rule: 'a = 5/7 g sin θ', run: (R, m, q) => slope(R, m, q, true) },
  { id: 'stop', name: 'Skidding to a stop', rule: 'd = v²/2μg', run(R, m, q) {
    const mu = q(0.25, 0.7), v = q(2, 6), w = new SimWorld(R, m); floor(w, { friction: mu });
    const b = w.add({ size: V(0.5, 0.1, 0.5), pos: V(0, 0.1, 0), vel: V(v, 0, 0), friction: mu });
    run(w, frames(v / (mu * G) + 0.5)); const x = b.translation().x, real = v * v / (2 * mu * G); w.free(); return Math.abs(x - real) / real; } },
  { id: 'bounce', name: 'Bounce height', rule: 'h₂ = e²h₁', run(R, m, q) {
    const h = q(0.8, 2.5), e = q(0.4, 0.9), r = 0.1, w = new SimWorld(R, m); floor(w, { bounce: e });
    const b = w.add({ size: r, pos: V(0, h + r, 0), bounce: e });
    const hit = Math.sqrt(2 * h / G), n = frames(hit + 2 * e * hit * 0.95); let top = 0, up = false;
    for (let i = 0; i < n; i++) { w.frame(); if (b.linvel().y > 0) up = true; if (up) top = Math.max(top, b.translation().y - r); }
    w.free(); return Math.abs(top - e * e * h) / (e * e * h); } },
  { id: 'steel', name: 'Steel ball on steel', rule: 'harder hits bounce less', uses: ['steel'], run(R, m, q) {
    const v = q(1, 4), r = 0.05, h = v * v / (2 * G), out = v * realSteel(v), real = out * out / (2 * G), w = new SimWorld(R, m); floor(w, {});
    const b = w.add({ size: r, pos: V(0, h + r, 0), mass: 4, steel: true }), n = frames(v / G + 1.6 * out / G); let top = 0, up = false;
    for (let i = 0; i < n; i++) { w.frame(); if (b.linvel().y > 0) up = true; if (up) top = Math.max(top, b.translation().y - r); }
    w.free(); return Math.abs(top - real) / real; } },
  { id: 'collide', name: 'Two balls colliding', rule: 'momentum and energy', run(R, m, q) {
    const a = q(0.5, 4), c = q(0.5, 4), v = q(2, 8), w = new SimWorld(R, m, { gravity: 0 });
    const A = w.add({ size: 0.2, pos: V(-1, 0, 0), vel: V(v, 0, 0), mass: a, bounce: 1, friction: 0 });
    const C = w.add({ size: 0.2, pos: V(0, 0, 0), mass: c, bounce: 1, friction: 0 });
    run(w, frames(1 / v + 0.3)); const x = A.linvel().x, y = C.linvel().x; w.free();
    return (Math.abs(x - v * (a - c) / (a + c)) + Math.abs(y - 2 * a * v / (a + c))) / (2 * v); } },
  { id: 'spin', name: 'Tumbling in space', rule: "Euler's rotation equations", run(R, m, q) {
    const s = V(q(0.2, 0.3), q(0.4, 0.5), q(0.6, 0.8)), n = frames(1), w = new SimWorld(R, m, { gravity: 0 });
    const I = [(s.y ** 2 + s.z ** 2) / 3, (s.x ** 2 + s.z ** 2) / 3, (s.x ** 2 + s.y ** 2) / 3], o = [q(0.5, 2), q(2, 5), q(0.5, 2)];
    const b = w.add({ size: s, pos: V(0, 0, 0), spin: V(...o) }); run(w, n);
    const g = b.angvel(), r = b.rotation(); w.free();
    // turn the engine's world-frame spin into the body's own frame
    const c = [-r.x, -r.y, -r.z], x = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const v = [g.x, g.y, g.z], t = x(c, v).map(k => 2 * k), t2 = x(c, t), got = v.map((k, i) => k + r.w * t[i] + t2[i]);
    const real = rk4(([a, b2, c2]) => [(I[1] - I[2]) / I[0] * b2 * c2, (I[2] - I[0]) / I[1] * c2 * a, (I[0] - I[1]) / I[2] * a * b2], o, n * FRAME, 1000);
    return Math.hypot(...got.map((k, i) => k - real[i])) / Math.hypot(...o); } },
  { id: 'stack', name: 'Stack standing still', rule: 'nothing should move', run(R, m, q) {
    const n = Math.floor(q(4, 9)), h = q(0.15, 0.4), w = new SimWorld(R, m); floor(w, {});
    const all = Array.from({ length: n }, (_, i) => w.add({ size: V(h, h, h), pos: V(0, h + 2 * h * i, 0) }));
    run(w, 180); let e = 0; all.forEach((b, i) => { const p = b.translation(); e += Math.hypot(p.x, p.y - h - 2 * h * i, p.z) / (2 * h); }); w.free(); return e / n; } },
];

// 5% error earns 50 points, 1% earns 83, 0.1% earns 98.
export const points = e => Number.isFinite(e) ? 100 / (1 + e / 0.05) : 0;

export function evaluate(R, model, seed, tests = TESTS) {
  const results = tests.map(t => {
    const i = TESTS.indexOf(t);
    let error; try { error = t.run(R, model, rng(seed * 1009 + i * 9176 + 7)); } catch { error = NaN; }
    return { id: t.id, name: t.name, error, points: points(error) };
  });
  return { score: results.reduce((a, r) => a + r.points, 0) / results.length, results };
}
export function average(R, model, seeds, tests = TESTS) {
  const runs = seeds.map(s => evaluate(R, model, s, tests));
  return { score: runs.reduce((a, r) => a + r.score, 0) / runs.length,
    results: runs[0].results.map((r, i) => ({ ...r, error: runs.reduce((a, x) => a + x.results[i].error, 0) / runs.length, points: runs.reduce((a, x) => a + x.results[i].points, 0) / runs.length })) };
}
