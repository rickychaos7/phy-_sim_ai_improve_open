// Checks for bending, heat, water, moving air and magnets. `measured` checks compare the
// engine with an experiment somebody did; the others with an exact answer. They are slower
// than reality/tests.js, so the search does not repeat them. Sources are in PHYSICS.md.
import { SimWorld, AIR } from '../engine/world.js';
import { Heat, shellStep, shells, standIn } from '../engine/heat.js';
import { Water } from '../engine/water.js';
import { Magnets, MU0, loopForce, loopField, hoopTension } from '../engine/magnets.js';
import { MATERIALS, expansion, stainlessStiffness } from '../engine/materials.js';

const V = (x, y, z) => ({ x, y, z }), block = (w, x) => w.add({ size: V(0.05, 0.05, 0.05), pos: V(x, 0, 0), fixed: true });
const run = (w, n) => { for (let i = 0; i < n; i++) w.frame(); };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

function ruler(R, m, load) { // how far the tip of a clamped steel ruler drops
  const w = new SimWorld(R, m), n = 8, L = 0.4, b = w.bars.add({ from: [0, 0, 0], to: [L, 0, 0], width: 0.025, height: 0.0004, material: 'spring', pieces: n, a: { body: block(w, -0.05) }, mass: 0.3032 / 9.81, damping: 0.01 }), B = b.bodies[n - 1];
  const end = () => { const q = B.rotation(), h = L / n / 2; return [(1 - 2 * (q.y * q.y + q.z * q.z)) * h, 2 * (q.x * q.y + q.w * q.z) * h]; };
  if (load) w.loads.push(() => w.push(B, [0, -load, 0], [0, 0, -load * end()[0]]));
  run(w, 240); const y = -(B.translation().y + end()[1]); w.free(); return y;
}
function hum(R, m) { // vibrations per second of a clamped steel bar carrying three sensors
  const w = new SimWorld(R, m, { gravity: 0 }), n = 10, b = w.bars.add({ from: [0, 0, 0], to: [0.5, 0, 0], width: 0.06, height: 0.01, material: 'spring', pieces: n, a: { body: block(w, -0.05) }, damping: 1e-5 }), B = b.bodies[n - 1];
  w.bars.links.forEach(l => { l.m = { ...l.m, E: 210e9 }; });
  const s = w.add({ size: 0.01, pos: V(0.49, 0, 0), mass: 0.12, material: 'steel' }), stiff = { ...w.bars.links[0].m, yield: 1e12 };
  w.bars.link(B, w.bars.local(B, [0.48, 0, 0]), s, [0, 0, 0], [0, 0, 0, 1], { A: 1e-3, Iz: 1e-7, Iy: 1e-7, J: 1e-7, cy: 0.01, cz: 0.01, m: stiff, material: 'spring', damping: 1e-5, bar: b });
  let last = 0; const up = []; w.loads.push(() => { if (w.time < 0.002) w.push(B, [0, -50, 0]); const y = B.translation().y; if (last < 0 && y >= 0) up.push(w.time - w.world.timestep * y / (y - last)); last = y; });
  run(w, 180); w.free(); return (up.length - 1) / (up.at(-1) - up[0]);
}
function snap(R, m, material, h) { // load on the end of a clamped plank when it first gives way
  const w = new SimWorld(R, m, { gravity: 0 }), L = 2, n = 11, b = w.bars.add({ from: [0, 0, 0], to: [L, 0, 0], width: 0.2, height: h, material, pieces: n, a: { body: block(w, -0.05) } }), t = MATERIALS[material];
  const real = (t.yield ? 1.5 * t.yield : t.strength) * 0.2 * h * h / 6 / (L - L / n / 2); let F = 0, at = 0;
  w.loads.push((_, dt) => { F += real / 4 * dt; w.push(b.bodies[n - 1], [0, -F, 0]); });
  for (let i = 0; i < 600 && !at; i++) { w.frame(); if (w.bars.broken || w.bars.links.some(l => l.strain > 0)) at = F; }
  w.free(); return [at, real];
}
function glow(R, m, T) { // degrees lost per second by a black ball in a vacuum with walls at 0 °C
  const w = new SimWorld(R, m, { gravity: 0 }), H = new Heat(w, { room: 0 }), b = w.add({ size: 0.02, pos: V(0, 0, 0), mass: 0.1, material: 'glass' }); H.set(b, T); run(w, 6); const lost = (T - H.at(b)) / 0.1; w.free(); return lost;
}
function skid(R, m) {
  const w = new SimWorld(R, m), H = new Heat(w); w.add({ size: V(100, 1, 100), pos: V(0, -1, 0), fixed: true, material: 'concrete' });
  w.add({ size: V(0.5, 0.1, 0.5), pos: V(0, 0.1, 0), vel: V(6, 0, 0), mass: 10 }); run(w, 150); const j = H.made; w.free(); return j;
}
function rod(R, m) { // heat creeping along a copper bar whose end is suddenly held at 100 °C
  const w = new SimWorld(R, m, { gravity: 0 }), H = new Heat(w, { speed: 10 }), hot = block(w, -0.05), n = 40, b = w.bars.add({ from: [0, 0, 0], to: [1, 0, 0], width: 0.05, height: 0.05, material: 'copper', pieces: n, a: { body: hot } }); H.set(hot, 100);
  const s = 300, t = MATERIALS.copper, reach = 2 * Math.sqrt(t.k / (t.density * t.c) * s), out = []; for (let i = 0; i < s * 60 / 10; i++) H.frame(1 / 60);
  const erfc = x => { let a = 0; const N = 400; for (let i = 0; i < N; i++) a += Math.exp(-((x * (i + 0.5) / N) ** 2)); return 1 - 2 / Math.sqrt(Math.PI) * a * x / N; };
  for (const i of [2, 6, 10, 14]) out.push([H.at(b.bodies[i]) - 20, 80 * erfc((i + 0.5) / n / reach)]); w.free(); return out;
}
function afloat(R, m, density) { // how deep a floating block sits. The water is filled in round it, so the level is known
  const s = 0.25, w = new SimWorld(R, m), V0 = 8 * s ** 3, real = 2 * s * density / 998, y = 1 - real + s; w.add({ size: V(5, 0.5, 5), pos: V(0, -0.5, 0), fixed: true });
  const b = w.add({ size: V(s, s, s), pos: V(0, y + 0.03, 0), mass: density * V0 }), W = new Water(w, { box: [-0.6, 0, -0.6, 0.6, 1.4, 0.6], cell: 0.1, fill: [[-0.6, 0, -0.6, 0.6, 1, 0.6]] });
  W.keep((X, Y, Z) => !(Math.abs(X) < s && Math.abs(Y - y) < s && Math.abs(Z) < s));
  const h = []; for (let i = 0; i < 360; i++) { w.frame(); if (i >= 180) h.push(b.translation().y); } w.free(); return [1 - (mean(h) - s), real];
}
function slosh(R, m) { // seconds for water to rock to and fro in a tank
  const w = new SimWorld(R, m), L = 1, D = 0.5, c = 0.05, W = new Water(w, { box: [0, 0, 0, L, 0.8, c], cell: c, fill: [[0, 0, 0, L, D, c]] }), flip = []; w.world.gravity = V(1, -9.81, 0); run(w, 20); w.world.gravity = V(0, -9.81, 0);
  let last = 0; for (let i = 0; i < 420; i++) { w.frame(); let s = 0; for (let k = 0; k < W.n; k++) s += W.x[k * 3]; s = s / W.n - L / 2; if (last < 0 && s >= 0) flip.push(w.time - s / (s - last) / 60); last = s; }
  const k = Math.PI / L; w.free(); return [(flip.at(-1) - flip[0]) / (flip.length - 1), 2 * Math.PI / Math.sqrt(9.81 * k * Math.tanh(k * D))];
}
function dam(R, m) { // speed of the front of a collapsing block of water, over sqrt(g x height)
  const w = new SimWorld(R, m), c = 0.015, H = 0.3, W = new Water(w, { box: [0, 0, 0, 1.61, 0.6, c], cell: c, fill: [[0, 0, 0, 0.6, H, c]] }), T = Math.sqrt(H / 9.81), at = [];
  while (w.time < T * 2.4) { w.frame(); const x = []; for (let i = 0; i < W.n; i++) x.push(W.x[i * 3]); x.sort((a, b) => b - a); if (w.time > T && x[4] < 1.55) at.push([w.time, x[4]]); }
  const a = at[0], b = at.at(-1); w.free(); return (b[1] - a[1]) / (b[0] - a[0]) / Math.sqrt(9.81 * H);
}
function slide(R, m) { // a thin sheet of water sliding over a smooth floor, slowed only by the floor: middle of the sheet against the law worked by hand
  const c = 0.01, D = 0.02, w = new SimWorld(R, m), W = new Water(w, { box: [0, 0, 0, 8, 0.06, c], cell: c, fill: [[0, 0, 0, 8, D, c]] }), K = 0.41, nu = 1e-6, out = [];
  for (let i = 0; i < W.n; i++) W.v[i * 3] = 1;
  const uf = U => { let a = 1e-6, b = U; for (let i = 0; i < 100; i++) { const f = (a + b) / 2; if (f / K * (Math.log(D * f / (0.11 * nu)) - 1) > U) b = f; else a = f; } return (a + b) / 2; };
  let U = 1, t = 0; const hand = []; for (const T of [0.2, 0.4, 0.6, 0.8]) { while (t < T - 5e-5) { const f = uf(U); U -= 1e-4 * f * f / D; t += 1e-4; } hand.push(U); }
  for (const T of [0.2, 0.4, 0.6, 0.8]) { while (w.time < T - 1e-6) w.frame(); let s = 0, n = 0; for (let i = 0; i < W.n; i++) if (W.x[i * 3] > 2.5 && W.x[i * 3] < 5.5) { s += W.v[i * 3]; n++; } out.push(s / n); }
  w.free(); return out.map((u, i) => [1 - u, 1 - hand[i]]); // compare the speed lost, not the speed kept
}
function edge(R, m) { // drag coefficient of a cube with one edge facing the wind
  const w = new SimWorld(R, m, { gravity: 0, air: true }), s = 0.1, a = Math.PI / 8, b = w.add({ size: V(s, s, s), pos: V(0, 0, 0), rot: { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }, vel: V(20, 0, 0), mass: 10 }); w.frame();
  const slow = (1 / b.linvel().x - 1 / 20) * 60; w.free(); return slow * 10 / (0.5 * AIR.density * 4 * s * s * Math.SQRT2);
}
function pipe(R, m, [ba, grams, moment]) { // steady speed of a magnet falling in a copper pipe
  const w = new SimWorld(R, m), M = new Magnets(w), a = 0.00635, L = 1.478; M.tube({ pos: [0, 0, 0], radius: 0.00725, wall: 0.0007, length: L, conductivity: 56e6 });
  const b = w.add({ size: V(0.003, a * ba, 0.003), pos: V(0, L / 2 - a * ba, 0), mass: grams / 1000 }), k = M.magnet(b, 1); k.cylinder = { a, b: a * ba }; k.total = moment;
  let n = 0; while (b.translation().y > -L / 2 + a * ba && n < 6000) { w.frame(); n++; } w.free(); return (L - 2 * a * ba) / (n / 60);
}
function hover(R, m) { // height at which one magnet floats above another, held on a rail
  const w = new SimWorld(R, m), M = new Magnets(w), r = 0.02, a = w.add({ size: r, pos: V(0, 0, 0), fixed: true }), b = w.add({ size: r, pos: V(0, 0.09, 0), mass: 0.25 }); b.lockRotations(true, true); b.setEnabledTranslations(false, true, false, true); b.setLinearDamping(3);
  M.magnet(a, 1.2); M.magnet(b, 1.2, [0, -1, 0]); run(w, 600); const y = b.translation().y, k = 1.2 * 4 / 3 * Math.PI * r ** 3 / MU0; w.free(); return [y, (3 * MU0 * k * k / (2 * Math.PI * 0.25 * 9.81)) ** 0.25];
}
function bottle(R, m) { // widest angle, in degrees, at which a charged particle still slips out of a magnetic bottle
  const w = new SimWorld(R, m, { gravity: 0 }), M = new Magnets(w); M.coil({ pos: [0, 1, 0], radius: 1, current: 1e5 }); M.coil({ pos: [0, -1, 0], radius: 1, current: 1e5 });
  const real = Math.asin(Math.sqrt(M.field([0, 0, 0])[1] / M.field([0, 1, 0])[1])) * 180 / Math.PI; let lo = real * 0.7, hi = real * 1.3;
  for (let i = 0; i < 6; i++) { const mid = (lo + hi) / 2, p = mid * Math.PI / 180; M.ions = []; const q = M.ion({ pos: [0, 0, 0], vel: [50 * Math.sin(p), 50 * Math.cos(p), 0], charge: 2e4, mass: 1 }); let out = false; for (let k = 0; k < 60 && !out; k++) { M.fly(1 / 480); out = Math.abs(q.x[1]) > 1.05; } out ? lo = mid : hi = mid; }
  w.free(); return [(lo + hi) / 2, real];
}
// A 1 cm steel ball let go on the axis of a big coil (4 m across, 5 T in the middle), 3 m from its middle, where the
// field (0.85 T and rising as it falls in) saturates it. Exact answer: its speed from m z'' = (Js / mu0) V dB/dz with
// the exact on-axis field, integrated finely here. Without saturation the old model pulled 1.2 to 3 times too hard.
export function ironPull(R, m, frames = [3, 6]) {
  const a = 2, I = 2 * a * 5 / MU0, r = 0.01, mass = 7800 * 4 / 3 * Math.PI * r ** 3, z0 = 3;
  const w = new SimWorld(R, m, { gravity: 0 }), M = new Magnets(w); M.coil({ pos: [0, 0, 0], radius: a, current: I });
  const b = w.add({ size: r, pos: V(0, z0, 0), mass }); M.steel(b);
  const got = []; for (let i = 1; i <= Math.max(...frames); i++) { w.frame(); if (frames.includes(i)) got.push(-b.linvel().y); } w.free();
  const acc = z => 2.15 / MU0 * (mass / 7800) * 3 * MU0 * I * a * a * z / (2 * (a * a + z * z) ** 2.5) / mass; // pull towards the middle
  let z = z0, v = 0; const h = 1e-5, out = []; for (let k = 1, t = 0; k <= Math.max(...frames); k++) { while (t < k / 60 - 1e-12) { const f = (zz, vv) => [vv, -acc(zz)], k1 = f(z, v), k2 = f(z + h / 2 * k1[0], v + h / 2 * k1[1]), k3 = f(z + h / 2 * k2[0], v + h / 2 * k2[1]), k4 = f(z + h * k3[0], v + h * k3[1]); z += h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]); v += h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]); t += h; } if (frames.includes(k)) out.push(-v); }
  return got.map((g, i) => [g, out[i]]);
}
// A disc-shaped stack: a cylinder magnet 15 mm across and 15 mm long dropped from rest down a plastic tube through a
// flat coil of thin wire (0.25 mm), 20 turns in one layer or 40 in two, wound on a 24 mm spool; the voltage is read
// without drawing current. Returns peak-to-peak voltage (per tesla of the magnet's strength) and ms between the peaks.
export function coilDrop(R, m, turnsN, h, g = 9.76, resolution = 20) {
  const w = new SimWorld(R, m, { gravity: g }), M = new Magnets(w); M.resolution = resolution; const turns = [], wd = 0.00025, a = 0.0075;
  for (let k = 0; k < turnsN; k++) { const layer = Math.floor(k / 20), i = k % 20; turns.push(M.coil({ pos: [0, (i - 9.5) * wd, 0], radius: 0.012 + (layer + 0.5) * wd, resistance: Infinity })); }
  const b = w.add({ size: V(a, a, a), pos: V(0, h, 0), mass: 0.02 }), k = M.magnet(b, 1); k.cylinder = { a, b: a }; k.total = Math.PI * a * a * 2 * a / MU0;
  const tr = []; let t = 0; w.systems.push({ after(dt) { t += dt; tr.push([t - dt / 2, turns.reduce((s, c) => s + c.emf, 0)]); } });
  while (b.translation().y > -0.05) w.frame(); w.free();
  const peak = sign => { let j = 1; for (let i = 2; i < tr.length - 1; i++) if (sign * tr[i][1] > sign * tr[j][1]) j = i; const [p, c, n] = [tr[j - 1], tr[j], tr[j + 1]], den = p[1] - 2 * c[1] + n[1], s = den ? 0.5 * (p[1] - n[1]) / den : 0; return [c[1] - 0.25 * (p[1] - n[1]) * s, c[0] + s * (s > 0 ? n[0] - c[0] : c[0] - p[0])]; };
  const hi = peak(1), lo = peak(-1); return { volts: hi[0] - lo[0], ms: Math.abs(hi[1] - lo[1]) * 1000 };
}
// Table 1 of Hessel, Freschi and dos Santos, Rev. Bras. Ens. Fis. 37, 1506 (2015): drop height in cm, then for the
// 20-turn and the 40-turn coil the ms between the peaks and the peak-to-peak volts.
const DROP = [[10, 11.5, 0.447, 11.8, 0.905], [15, 9.41, 0.552, 9.59, 1.09], [20, 8.23, 0.633, 8.34, 1.26], [25, 7.29, 0.712, 7.34, 1.44], [30, 6.77, 0.775, 6.69, 1.57], [35, 6.08, 0.839, 6.27, 1.68], [40, 5.75, 0.892, 5.88, 1.82], [45, 5.42, 0.948, 5.46, 1.93]];
// The magnet's strength is not given in the paper, so it is fitted to one drop (20 turns, 20 cm) and the other 15 are the test.
function dropVolts(R, m) { const runs = DROP.map(([h, , v20, , v40]) => [coilDrop(R, m, 20, h / 100).volts, v20, coilDrop(R, m, 40, h / 100).volts, v40]); const Br = runs[2][1] / runs[2][0];
  return runs.flatMap(([a, v20, b, v40], i) => i === 2 ? [[b * Br, v40]] : [[a * Br, v20], [b * Br, v40]]); }
function dropTimes(R, m) { return DROP.flatMap(([h, t20, , t40]) => [[coilDrop(R, m, 20, h / 100).ms, t20], [coilDrop(R, m, 40, h / 100).ms, t40]]); }

// A steel bar held at both ends, warmed evenly (temperature set directly, so only expansion and stiffness are
// tested). heldPush: push on the ends at T °C against E A strain / (1 + strain). bow: a slender bar on pins with a
// small sideways load in the middle; how far it bows at no warming (d0) and at a share of the Euler buckling strain
// (d) gives the push at which it would buckle, N / (1 - d0 / d) (the classic amplification 1 / (1 - P / Pcr)),
// against Euler's pi^2 E I / L^2. A temperature function is used instead of the Heat system, which has its own checks.
function heldBar(R, m, T, { pin = false, n = 10, L = 1, h = 0.05, load = 0, frames = 240, material = 'steel' } = {}) {
  const w = new SimWorld(R, m, { gravity: 0 }); let t = 20; w.heat = { at: () => t };
  const A = w.add({ size: V(0.05, 0.05, 0.05), pos: V(-0.05, 0, 0), fixed: true }), B = w.add({ size: V(0.05, 0.05, 0.05), pos: V(L + 0.05, 0, 0), fixed: true });
  const b = w.bars.add({ from: [0, 0, 0], to: [L, 0, 0], width: 0.05, height: h, material, pieces: n, a: { body: A, pin }, b: { body: B, pin }, damping: 0.01 });
  const mid = n % 2 ? [b.bodies[(n - 1) / 2]] : [b.bodies[n / 2 - 1], b.bodies[n / 2]]; if (load) w.loads.push(() => mid.forEach(o => w.push(o, [0, -load / mid.length, 0])));
  const d = []; for (let i = 0; i < frames; i++) { t = 20 + (T - 20) * Math.min(1, i / (frames / 2)); w.frame(); d.push(-mid.reduce((s, o) => s + o.translation().y, 0) / mid.length); }
  const N = -mean(b.links.map(l => l.N)), sag = mean(d.slice(-60)); w.free(); return { N, sag };
}
// Stainless steel (304) held at both ends and cooled: it pulls on its ends with E(T) A strain / (1 + strain), E from
// NIST's modulus fit (1.4% stiffer at -40 °C than at 20 °C), strain from NIST's expansion fit. Stays elastic (about 160 MPa at -40 °C).
function coldPull(R, m) { return [-20, -40].map(T => { const e = expansion('stainless', T); return [heldBar(R, m, T, { material: 'stainless' }).N, MATERIALS.stainless.E * stainlessStiffness(T) * 0.05 * 0.05 * e / (1 + e)]; }); }
function heldPush(R, m) { return [50, 80].map(T => { const e = expansion('steel', T); return [heldBar(R, m, T).N, 200e9 * 0.05 * 0.05 * e / (1 + e)]; }); }
// Short thick steel beams also bend by shear. Exact answers (Timoshenko): a cantilever with an end load drops
// P L^3 / (3 E I) + P L / (k G A), a beam on pins loaded in the middle P L^3 / (48 E I) + P L / (4 k G A), with k = 5/6
// for a rectangle (Haukaas, "Timoshenko Beam Elements"). Loads rise slowly and stay elastic (stress about 50 MPa).
export function thick(R, m, { L, h, n, pin = false, frames = 240 }) {
  const w = new SimWorld(R, m, { gravity: 0 }), wd = 0.05, A = wd * h, I = wd * h ** 3 / 12, t = MATERIALS.steel, E = t.E, G = E / (2 * (1 + t.nu)), P = 50e6 * wd * h * h / 6 / (pin ? L / 4 : L);
  const b = w.bars.add({ from: [0, 0, 0], to: [L, 0, 0], width: wd, height: h, material: 'steel', pieces: n, a: { body: w.add({ size: V(0.05, 0.05, 0.05), pos: V(-0.06, 0, 0), fixed: true }), pin }, b: pin ? { body: w.add({ size: V(0.05, 0.05, 0.05), pos: V(L + 0.06, 0, 0), fixed: true }), pin } : undefined, damping: 0.002 });
  const B = b.bodies[pin ? (n - 1) / 2 : n - 1], tip = () => { const q = B.rotation(), s = pin ? 0 : L / n / 2; return [(1 - 2 * (q.y * q.y + q.z * q.z)) * s, 2 * (q.x * q.y + q.w * q.z) * s]; };
  w.loads.push(() => { const f = Math.min(1, w.time / 2); w.push(B, [0, -P * f, 0], [0, 0, -P * f * tip()[0]]); }); // a sudden load makes a stress wave that bends finely cut bars for good
  run(w, frames); const y = -(B.translation().y + tip()[1]), yielded = w.bars.links.some(l => l.strain > 0); w.free();
  const bend = pin ? P * L ** 3 / (48 * E * I) : P * L ** 3 / (3 * E * I), shear = (pin ? P * L / 4 : P * L) / (5 / 6 * G * A);
  return { y, exact: bend + shear, euler: bend, yielded };
}

export function bow(R, m, n = 16) {
  const L = 1, h = 0.02, I = 0.05 * h ** 3 / 12, euler = Math.PI ** 2 * 200e9 * I / (L * L), load = 48 * 200e9 * I * (L / 4000) / L ** 3, o = { pin: true, n, L, h, load, frames: 600 };
  const d0 = heldBar(R, m, 20, o).sag, warm = s => { let T = 20; while (expansion('steel', T) < s * euler / (200e9 * 0.05 * h)) T += 0.001; return T; };
  return [0.5, 0.8].map(s => { const r = heldBar(R, m, warm(s), o); return [r.N / (1 - d0 / r.sag), euler]; });
}

// Exact answers for a body cooled through its surface with a fixed heat-transfer coefficient (Carslaw and
// Jaeger, Conduction of Heat in Solids, 1959, sections 3.11 and 9.4): share of the starting temperature
// difference left at the middle (or on average) after a time Fo = time x diffusivity / half-width^2.
function roots(f, step, n, part = 1) { const out = []; for (let i = 0; i < n; i++) { let lo = i * step + 1e-9, hi = (i + part) * step - 1e-9; for (let k = 0; k < 100; k++) { const m = (lo + hi) / 2; f(lo) * f(m) <= 0 ? hi = m : lo = m; } out.push((lo + hi) / 2); } return out; }
export function ballExact(Bi, Fo) { return roots(z => 1 - z / Math.tan(z) - Bi, Math.PI, 60).reduce((s, z) => s + 4 * (Math.sin(z) - z * Math.cos(z)) / (2 * z - Math.sin(2 * z)) * Math.exp(-z * z * Fo), 0); }
export function slabExact(Bi, Fo, average) { return roots(z => z * Math.tan(z) - Bi, Math.PI, 80, 0.5).reduce((s, z) => s + 4 * Math.sin(z) / (2 * z + Math.sin(2 * z)) * Math.exp(-z * z * Fo) * (average ? Math.sin(z) / z : 1), 0); }
export function cooled(half, Bi, Fo, steps = 400) { // shells of a ball (one number) or box (three half-sizes): middle and average left
  const k = 40, rc = 3.6e6, box = Array.isArray(half), L = box ? Math.min(...half) : half, V = box ? 8 * half[0] * half[1] * half[2] : 4 / 3 * Math.PI * L ** 3;
  const f = box ? standIn(...half) : { R: L, p: 3, A: 4 * Math.PI * L * L }, g = shells(rc * V, k, f.A, f.R, f.p), dt = Fo * L * L / (k / rc) / steps;
  let T = new Float64Array(g.c.length).fill(1); for (let i = 0; i < steps; i++) ({ T } = shellStep(T, g.c, g.G, g.Gs, Bi * k / L * f.A, 0, dt));
  return { middle: T[0], average: T.reduce((s, t, i) => s + g.c[i] * t, 0) / (rc * V) };
}
function ballCooling() { return [[1, 0.1], [1, 0.3], [5, 0.1], [5, 0.3]].map(([Bi, Fo]) => [cooled(0.05, Bi, Fo).middle, ballExact(Bi, Fo)]); }
function boxCooling() { // a cube, a brick and a plate: the box answer is the product of three slab answers
  const out = []; for (const h of [[1, 1, 1], [2, 1, 0.5], [10, 10, 1]]) for (const [Bi, Fo] of [[1, 0.1], [5, 0.1], [5, 0.3]]) {
    const half = h.map(x => x * 0.05), L = Math.min(...half), ex = avg => half.map(x => slabExact(Bi * x / L, Fo * L * L / (x * x), avg)).reduce((a, b) => a * b, 1), r = cooled(half, Bi, Fo);
    out.push([r.middle, ex(false)], [r.average, ex(true)]); }
  return out;
}

const RULER = [[0, 0.090], [0.098, 0.154], [0.196, 0.200], [0.294, 0.231], [0.392, 0.253], [0.490, 0.270], [0.588, 0.283]];
const COOLING = [[240, 10.69], [220, 8.81], [200, 7.40], [180, 6.10], [160, 4.89], [140, 3.88], [120, 3.02], [100, 2.30], [80, 1.74]];
const PIPE = [[1, 12.1, 1.76, 0.0687], [1.5, 17.9, 2.36, 0.1045], [2, 23.8, 3.23, 0.1275], [3, 36.4, 5.00, 0.1825], [4, 48.2, 6.37, 0.2473], [1, 12.9, 1.17, 0.1513]];
// Push between two thin loops carrying 1 A each, with parallel axes, against the exact values printed by Babic and by
// Kalantarov-Zeitlin's method (arXiv 2106.09496, examples 1, 2, 4 and 9): [radius a, radius b, centre of b, published
// values with their components and unit]. The push is on loop b; loop a sits at the origin, both axes along z.
const BABIC = [[0.0425, 0.02, [0, 0.003, 0], [[1, 0.0754774971002900]], 1e-6], [0.0425, 0.02, [0, 0.003, 0.001], [[1, 0.0748858332720979], [2, -0.0510570118824195]], 1e-6],
  [0.0425, 0.02, [0, 0.003, 0.011], [[1, 0.0269284649078900], [2, -0.419426221842137]], 1e-6], [0.0425, 0.02, [0.0021213, 0.0021213, 0.008], [[0, 0.031795776094544], [2, -0.347887153545896]], 1e-6],
  [1, 0.5, [0, 2, 2], [[1, -13.05164071847218], [2, 0.5836068102838426]], 1e-9]];
export function coilPush() { return BABIC.flatMap(([a, b, c, vals, unit]) => { const f = loopForce({ pos: [0, 0, 0], axis: [0, 0, 1], radius: a, current: 1 }, { pos: c, axis: [0, 0, 1], radius: b, current: 1 }); return vals.map(([i, v]) => [f[i] / unit, v]); }); }
// Hoop tension in a ring of radius 1 m whose winding is a round bundle 5 cm in radius carrying 1000 A spread
// evenly, worked out independently by filling the bundle with thin filaments (nr rings of them, 6 (2i + 1) in ring i, so
// each carries the same current on the same area) and adding up every filament's push on every other (exact loop field).
export function hoopFilaments(nr = 12) {
  const a = 1, b = 0.05, I = 1000, fil = []; for (let i = 0; i < nr; i++) { const n = 6 * (2 * i + 1), r = b * (i + 0.5) / nr; for (let j = 0; j < n; j++) { const t = 2 * Math.PI * (j + 0.5) / n; fil.push([a + r * Math.cos(t), r * Math.sin(t)]); } }
  const k = I / fil.length; let T = 0; for (let j = 0; j < fil.length; j++) { let Bz = 0; for (let q = 0; q < fil.length; q++) if (q !== j) Bz += loopField([0, fil[q][1], 0], [0, 1, 0], fil[q][0], k, [fil[j][0], fil[j][1], 0])[1]; T += k * Bz * fil[j][0]; }
  return [T, hoopTension(a, b, I)];
}
// pairs: [engine, reality]. limit: the error above which the code's own test fails.
export const PHYSICS = [
  { topic: 'Bending', name: 'Steel ruler with weights on its tip', unit: 'm of drop', measured: true, limit: 0.05, run: (R, m) => RULER.map(([F, y]) => [ruler(R, m, F), y]) },
  { topic: 'Bending', name: 'Vibrating steel bar', unit: 'per second', measured: true, limit: 0.08, run: (R, m) => [[hum(R, m), 31.9]] },
  { topic: 'Bending', name: 'Short thick steel beams: end-loaded and on pins (shear, Timoshenko)', unit: 'm of drop', limit: 0.005, run: (R, m) => [thick(R, m, { L: 0.3, h: 0.1, n: 16 }), thick(R, m, { L: 0.4, h: 0.1, n: 9, pin: true }), thick(R, m, { L: 0.5, h: 0.05, n: 16 })].map(r => [r.y, r.exact]) },
  { topic: 'Bending', name: 'Load that breaks wood and glass, or bends steel for good', unit: 'N', limit: 0.04, run: (R, m) => [['wood', 0.03], ['glass', 0.02], ['steel', 0.02]].map(([k, h]) => snap(R, m, k, h)) },
  { topic: 'Heat', name: 'Hot thermometer cooling in a vacuum', unit: 'times its speed at 80 °C', measured: true, limit: 0.05, run: (R, m) => { const base = glow(R, m, 80); return COOLING.slice(0, -1).map(([T, v]) => [glow(R, m, T) / base, v / 1.74]); } },
  { topic: 'Heat', name: 'Heat made by a skidding box', unit: 'J', limit: 0.01, run: (R, m) => [[skid(R, m), 180]] },
  { topic: 'Heat', name: 'Heat creeping along a copper bar', unit: '°C of warming', limit: 0.08, run: rod },
  { topic: 'Heat', name: 'Middle of a hot ball cooled from outside', unit: 'share of the starting difference', limit: 0.01, run: ballCooling },
  { topic: 'Heat', name: 'Middle and average of hot boxes cooled from outside', unit: 'share of the starting difference', limit: 0.03, run: boxCooling },
  { topic: 'Expansion', name: 'Steel bar held at both ends, warmed: push on the ends', unit: 'N', limit: 0.001, run: heldPush },
  { topic: 'Expansion', name: 'Stainless steel bar held at both ends, cooled to -20 and -40 °C: pull on the ends (NIST fits)', unit: 'N', limit: 0.001, run: coldPull },
  { topic: 'Expansion', name: 'Slender steel bar on pins, warmed until it buckles (Euler)', unit: 'N', limit: 0.012, run: (R, m) => bow(R, m) },
  { topic: 'Water', name: 'Collapsing wall of water', unit: 'x √(g x height)', measured: true, limit: 0.16, run: (R, m) => [[dam(R, m), 1.47]] },
  { topic: 'Water', name: 'Sheet of water slowed by a smooth floor (law of the wall)', unit: 'share of its speed lost', limit: 0.015, run: slide },
  { topic: 'Water', name: 'How deep floating blocks sit', unit: 'm', limit: 0.08, run: (R, m) => [300, 600, 850].map(d => afloat(R, m, d)) },
  { topic: 'Water', name: 'Water rocking in a tank', unit: 's', limit: 0.05, run: (R, m) => [slosh(R, m)] },
  { topic: 'Moving air', name: 'Wind on a cube, edge first', unit: 'drag coefficient', measured: true, limit: 0.1, run: (R, m) => [[edge(R, m), 0.80]] },
  { topic: 'Magnets', name: 'Magnets falling in a copper pipe', unit: 'm/s', measured: true, limit: 0.08, run: (R, m) => PIPE.map(p => [pipe(R, m, p), p[3]]) },
  { topic: 'Magnets', name: 'Magnet dropped through a coil: time between the voltage peaks', unit: 'ms', measured: true, limit: 0.02, run: dropTimes },
  { topic: 'Magnets', name: 'Magnet dropped through a coil: peak-to-peak voltage (strength fitted on one drop)', unit: 'V', measured: true, limit: 0.025, run: dropVolts },
  { topic: 'Magnets', name: 'Steel ball pulled by a strong coil (saturated steel)', unit: 'm/s', limit: 0.005, run: (R, m) => ironPull(R, m) },
  { topic: 'Magnets', name: 'Push between two coils with parallel axes (published exact values, Babic and Kalantarov-Zeitlin)', unit: 'µN or nN', limit: 0.0001, run: () => coilPush() },
  { topic: 'Magnets', name: 'Hoop tension in a coil from its own current: thin-ring formula against 864 filaments', unit: 'N', limit: 0.003, run: () => { const [f, T] = hoopFilaments(12); return [[T, f]]; } },
  { topic: 'Magnets', name: 'Magnet floating above a magnet', unit: 'm', limit: 0.01, run: (R, m) => [hover(R, m)] },
  { topic: 'Magnets', name: 'Escape angle of a magnetic bottle', unit: '°', limit: 0.05, run: (R, m) => [bottle(R, m)] },
];
export function check(R, model, one) { const pairs = one.run(R, model); return { topic: one.topic, name: one.name, unit: one.unit, measured: !!one.measured, limit: one.limit, pairs, error: mean(pairs.map(([a, b]) => Math.abs(a - b) / Math.abs(b))) }; }
