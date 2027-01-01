// A scene is plain JSON: a list of things and joints. The presets, the
// buttons and any AI all build scenes with this one format.
import { SimWorld } from './world.js';
import { MATERIALS } from './materials.js';
import { Heat } from './heat.js';
import { Water } from './water.js';
import { Magnets } from './magnets.js';

export const COLORS = ['coral', 'white', 'ink', 'sun', 'sky'];
const num = (v, lo, hi, d) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
const list = (a, n) => (Array.isArray(a) ? a : []).filter(v => v && typeof v === 'object').slice(0, n);
const made = (m, d) => Object.hasOwn(MATERIALS, m) ? m : d;
const dir = (a, d) => { const v = vec(a, -1, 1, d), l = Math.hypot(...v); return l > 1e-6 ? v.map(k => k / l) : d; };
const vec = (a, lo, hi, d) => Array.isArray(a) && a.length === 3 ? a.map((v, i) => num(v, lo, hi, d[i])) : d;

// Anything can be handed in; only safe, sensible values come out.
export function cleanScene(raw) {
  if (!raw || !['things', 'bars', 'ions'].some(k => Array.isArray(raw[k]) && raw[k].length)) throw new Error('the scene has no things in it');
  const ids = new Set();
  const things = list(raw.things, 220).map((t, i) => {
    const id = String(t.id ?? `t${i}`).slice(0, 40), ball = t.shape === 'ball'; ids.add(id);
    const size = ball ? num(t.size, 0.01, 6, 0.3) : vec(t.size, 0.02, 40, [0.5, 0.5, 0.5]), material = made(t.material, t.steel === true ? 'steel' : undefined);
    const own = made(t.material) ? MATERIALS[t.material].density * (ball ? 4 / 3 * Math.PI * size ** 3 : size[0] * size[1] * size[2]) : 1; // a named material sets the weight
    return { id, shape: ball ? 'ball' : 'box', size, material, temp: num(t.temp, -200, 1500, undefined), magnet: num(t.magnet, -1.4, 1.4, 0), axis: dir(t.axis, [0, 1, 0]), charge: num(t.charge, -0.001, 0.001, 0),
      pos: vec(t.pos, -60, 60, [0, 3, 0]), rot: vec(t.rot, -360, 360, [0, 0, 0]), vel: vec(t.vel, -60, 60, [0, 0, 0]), spin: vec(t.spin, -400, 400, [0, 0, 0]), steel: t.steel === true, trail: t.trail === true,
      mass: num(t.mass, 0.0001, 1e6, own), fixed: t.fixed === true, friction: num(t.friction, 0, 2, 0.5), bounce: num(t.bounce, 0, 1, 0.1),
      color: COLORS.includes(t.color) ? t.color : COLORS[i % 2] };
  });
  const joints = (Array.isArray(raw.joints) ? raw.joints : []).slice(0, 150)
    .filter(j => j && ids.has(String(j.a)) && ids.has(String(j.b)) && String(j.a) !== String(j.b))
    .map(j => ({ type: ['hinge', 'weld'].includes(j.type) ? j.type : 'ball', a: String(j.a), b: String(j.b), at: vec(j.at, -60, 60, [0, 0, 0]), axis: vec(j.axis, -1, 1, [0, 0, 1]) }));
  const bars = list(raw.bars, 12).map(b => ({ from: vec(b.from, -60, 60, [-2, 2, 0]), to: vec(b.to, -60, 60, [2, 2, 0]), width: num(b.width, 0.01, 3, 0.3), height: num(b.height, 0.002, 1, 0.05), material: made(b.material, 'steel'),
    pieces: Math.round(num(b.pieces, 3, 24, 12)), temp: num(b.temp, -200, 1500, undefined), a: ids.has(String(b.a)) ? String(b.a) : null, b: ids.has(String(b.b)) ? String(b.b) : null, pin: b.pin === true })).filter(b => Math.hypot(...b.to.map((v, i) => v - b.from[i])) > 0.1);
  let water = null;
  if (raw.water && typeof raw.water === 'object') {
    const at = vec(raw.water.at, -30, 30, [0, 0, 0]), want = vec(raw.water.size, 0.4, 14, [4, 2, 1.5]), part = num(raw.water.part, 0.05, 1, 1), full = num(raw.water.depth, 0.05, want[1], want[1] / 2);
    const cell = Math.max(Math.cbrt(want[0] * part * full * want[2] / 900), Math.cbrt(want[0] * want[1] * want[2] / 5000)), size = want.map(v => Math.max(3, Math.round(v / cell)) * cell); // sized so it runs in real time, with whole cells from wall to wall
    const box = [at[0] - size[0] / 2, Math.max(0, at[1]), at[2] - size[2] / 2, at[0] + size[0] / 2, Math.max(0, at[1]) + size[1], at[2] + size[2] / 2];
    water = { box, depth: Math.min(size[1], Math.max(1, Math.round(full / cell * 2)) * cell / 2), part: Math.max(1, Math.round(size[0] * part / cell)) * cell / size[0], cell }; // part: how much of the length starts full, for a wall of water
  }
  const round = (o, d) => ({ pos: vec(o.pos, -30, 30, [0, 3, 0]), axis: dir(o.axis, [0, 1, 0]), radius: num(o.radius, 0.05, 10, d) });
  const coils = list(raw.coils, 12).map(c => ({ ...round(c, 1.5), current: num(c.current, -1e8, 1e8, 1e6) })), tubes = list(raw.tubes, 4).map(t => ({ ...round(t, 0.4), wall: num(t.wall, 0.0005, 0.5, 0.03), length: num(t.length, 0.1, 12, 4) }));
  const fans = list(raw.fans, 4).map(f => ({ pos: vec(f.pos, -30, 30, [-4, 1, 0]), dir: dir(f.dir, [1, 0, 0]), width: num(f.width, 0.1, 5, 1), speed: num(f.speed, 0, 60, 10) })), ions = list(raw.ions, 80).map(i => ({ pos: vec(i.pos, -30, 30, [0, 3, 0]), vel: vec(i.vel, -60, 60, [3, 3, 0]), charge: num(i.charge, -1e4, 1e4, 80) }));
  return { gravity: num(raw.gravity, 0, 30, 9.81), air: raw.air !== false, wind: vec(raw.wind, -30, 30, [0, 0, 0]), things, joints, bars, water, coils, tubes, fans, ions, heatSpeed: num(raw.heatSpeed, 1, 1000, 1) };
}
const quat = ([x, y, z]) => { // degrees, XYZ order
  const [a, b, c] = [x, y, z].map(v => v * Math.PI / 360), s = Math.sin, k = Math.cos;
  return { x: s(a) * k(b) * k(c) + k(a) * s(b) * s(c), y: k(a) * s(b) * k(c) - s(a) * k(b) * s(c), z: k(a) * k(b) * s(c) + s(a) * s(b) * k(c), w: k(a) * k(b) * k(c) - s(a) * s(b) * s(c) };
};
const local = (body, [x, y, z]) => { // world point to body point
  const p = body.translation(), q = body.rotation(), v = [x - p.x, y - p.y, z - p.z], u = [-q.x, -q.y, -q.z];
  const X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const t = X(u, v).map(k => 2 * k), t2 = X(u, t);
  return { x: v[0] + q.w * t[0] + t2[0], y: v[1] + q.w * t[1] + t2[1], z: v[2] + q.w * t[2] + t2[2] };
};
export const addThing = (sim, t) => sim.add({ size: t.shape === 'ball' ? t.size : { x: t.size[0] / 2, y: t.size[1] / 2, z: t.size[2] / 2 },
  pos: { x: t.pos[0], y: t.pos[1], z: t.pos[2] }, rot: quat(t.rot), vel: { x: t.vel[0], y: t.vel[1], z: t.vel[2] },
  spin: t.spin && { x: t.spin[0], y: t.spin[1], z: t.spin[2] }, steel: t.steel, mass: t.mass, fixed: t.fixed, friction: t.friction, bounce: t.bounce, material: t.material, fast: true });

export function build(R, model, scene) {
  const sim = new SimWorld(R, model, { gravity: scene.gravity, air: scene.air, wind: { x: scene.wind[0], y: scene.wind[1], z: scene.wind[2] } }), bodies = new Map();
  sim.add({ size: { x: 80, y: 1, z: 80 }, pos: { x: 0, y: -1, z: 0 }, fixed: true, friction: 0.7, bounce: 0.1 });
  const placed = scene.things.map(thing => { const body = addThing(sim, thing); bodies.set(thing.id, body); return { thing, body }; });
  for (const j of scene.joints) {
    const a = bodies.get(j.a), b = bodies.get(j.b), n = Math.hypot(...j.axis) || 1, u = j.axis.map(v => v / n * 0.25);
    // Two ball joints on a line make a hinge; three off the line make a weld.
    const off = j.type === 'ball' ? [[0, 0, 0]] : j.type === 'hinge' ? [u, u.map(v => -v)] : [[0.2, 0, 0], [-0.1, 0.17, 0], [-0.1, -0.1, 0.17]];
    for (const o of off) { const p = j.at.map((v, i) => v + o[i]); sim.world.createImpulseJoint(R.JointData.spherical(local(a, p), local(b, p)), a, b, true).setContactsEnabled(false); }
  }
  const S = scene, hot = [...S.things, ...S.bars].some(t => t.temp !== undefined); let heat = null, magnets = null, water = null;
  if (hot) { heat = new Heat(sim, { speed: S.heatSpeed }); for (const { thing, body } of placed) if (thing.temp !== undefined) heat.set(body, thing.temp); }
  const bars = S.bars.map(b => { const end = id => id ? { body: bodies.get(id), pin: b.pin } : undefined, bar = sim.bars.add({ ...b, a: end(b.a), b: end(b.b) }); if (heat && b.temp !== undefined) { bar.bodies.forEach(o => heat.set(o, b.temp)); sim.bars.made(bar); } return bar; });
  if (S.coils.length || S.tubes.length || S.ions.length || S.things.some(t => t.magnet || t.charge)) {
    magnets = new Magnets(sim); S.coils.forEach(c => magnets.coil(c)); S.tubes.forEach(t => magnets.tube(t)); S.ions.forEach(i => magnets.ion({ ...i, mass: 1 }));
    for (const { thing, body } of placed) { if (thing.magnet) magnets.magnet(body, thing.magnet, thing.axis); else if (MATERIALS[thing.material]?.iron && !thing.fixed) magnets.steel(body); if (thing.charge) magnets.charge(body, thing.charge); }
    for (const t of S.tubes) if (Math.abs(t.axis[1]) > 0.99) for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r = t.radius + 0.05, c = Math.cos(a / 2), s = Math.sin(a / 2); sim.add({ size: { x: 0.05, y: t.length / 2, z: r * 0.28 }, pos: { x: t.pos[0] + Math.cos(a) * r, y: t.pos[1], z: t.pos[2] - Math.sin(a) * r }, rot: { x: 0, y: s, z: 0, w: c }, fixed: true, friction: 0, material: 'copper' }); }
  }
  sim.fans.push(...S.fans);
  if (S.water) {
    const [x0, y0, z0, x1, y1, z1] = S.water.box, h = (y1 - y0) / 2, t = 0.1, wall = (x, z, a, b) => sim.add({ size: { x: a, y: h, z: b }, pos: { x, y: y0 + h, z }, fixed: true, friction: 0.1, material: 'glass', dry: true }), X = (x0 + x1) / 2, Z = (z0 + z1) / 2, a = (x1 - x0) / 2, b = (z1 - z0) / 2;
    wall(x0 - t, Z, t, b + 2 * t); wall(x1 + t, Z, t, b + 2 * t); wall(X, z0 - t, a, t); wall(X, z1 + t, a, t);
    if (y0 > 0.02) sim.add({ size: { x: a, y: t, z: b }, pos: { x: X, y: y0 - t, z: Z }, fixed: true, dry: true });
    water = new Water(sim, { box: S.water.box, cell: S.water.cell, fill: [[x0, y0, z0, x0 + (x1 - x0) * S.water.part, y0 + S.water.depth, z1]] }); water.look(0); water.keep((x, y, z) => !water.things.some(b => water.depth(b, [x - x0 - b.p[0], y - y0 - b.p[1], z - z0 - b.p[2]]) < 0));
  }
  return { sim, placed, bars, heat, magnets, water };
}

const tower = () => { const t = []; for (let y = 0; y < 7; y++) for (let x = 0; x < 3; x++) for (let z = 0; z < 2; z++) t.push({ shape: 'box', size: [0.78, 0.78, 0.78], pos: [x * 0.8 + 1.2, 0.39 + y * 0.78, z * 0.8 - 0.4], color: (x + y + z) % 3 ? 'white' : 'sun', friction: 0.6 }); return t; };
const dominoes = () => { const t = []; for (let i = 0; i < 46; i++) { const a = i * 0.155, r = 4.6 - i * 0.045; t.push({ shape: 'box', size: [0.14, 1.1, 0.55], pos: [Math.cos(a) * r, 0.55, Math.sin(a) * r], rot: [0, -a * 180 / Math.PI + 90, 0], color: i % 6 ? 'white' : 'coral', mass: 0.5 }); } return t; };
const spray = () => Array.from({ length: 48 }, (_, i) => { const y = 1 - 2 * (i + 0.5) / 48, a = i * 2.39996, r = Math.sqrt(1 - y * y), v = 6; return { pos: [0, 4, 0], vel: [v * r * Math.cos(a), v * y, v * r * Math.sin(a)], charge: 80 }; });
export const PRESETS = {
  'Wrecking ball': { things: [...tower(), { id: 'beam', shape: 'box', size: [0.5, 0.3, 3], pos: [-0.6, 8.6, 0], fixed: true, color: 'ink' }, { id: 'arm', shape: 'box', size: [0.09, 5.6, 0.09], pos: [-3.4, 8.6, 0], rot: [0, 0, -90], color: 'ink', mass: 4 }, { id: 'ball', shape: 'ball', size: 0.75, pos: [-6.2, 8.6, 0], color: 'coral', mass: 90 }],
    joints: [{ type: 'ball', a: 'beam', b: 'arm', at: [-0.6, 8.6, 0] }, { type: 'weld', a: 'arm', b: 'ball', at: [-6.2, 8.6, 0] }] },
  Dominoes: { things: [...dominoes(), { shape: 'ball', size: 0.32, pos: [4.6, 1.0, -0.75], vel: [0, 0, 5], mass: 1.5, color: 'sun' }] },
  Catapult: { things: [{ id: 'base', shape: 'box', size: [0.5, 1, 1.4], pos: [-2, 0.5, 0], fixed: true, color: 'ink' }, { id: 'plank', shape: 'box', size: [6, 0.14, 1], pos: [-2, 1.08, 0], mass: 4, color: 'white', friction: 0.9 }, { id: 'shot', shape: 'ball', size: 0.3, pos: [-4.7, 1.46, 0], mass: 1, color: 'coral', friction: 0.9 }, { shape: 'box', size: [1, 1, 1], pos: [0.3, 7, 0], mass: 25, color: 'sun' }, ...tower().filter(t => t.pos[1] < 4.7 && t.pos[0] < 1.5).map(t => ({ ...t, mass: 0.12, pos: [t.pos[0] - 9, t.pos[1], t.pos[2]] }))].map(t => ({ ...t, pos: [t.pos[0] + 4, t.pos[1], t.pos[2]] })),
    joints: [{ type: 'hinge', a: 'base', b: 'plank', at: [2, 1.08, 0], axis: [0, 0, 1] }] },
  Curveballs: { things: [['coral', 30], ['white', 0], ['sun', -30]].map(([color, w], i) => ({ shape: 'ball', size: 0.2, pos: [-11, 2.6, (i - 1) * 1.1], vel: [21, 5, 0], spin: [0, 0, w], mass: 1, color, trail: true, bounce: 0.3 })) },
  'Steel balls': { things: [...[0.5, 2, 5, 9].map((h, i) => ({ shape: 'ball', size: 0.4, pos: [i * 2 - 3, h + 0.4, 0], mass: 2100, color: ['white', 'sun', 'coral', 'ink'][i], steel: true, trail: true }))] },
  'Drop race': { things: [{ shape: 'ball', size: 0.35, pos: [-2.4, 12, 0], mass: 1400, color: 'ink', bounce: 0.5 }, { shape: 'ball', size: 0.35, pos: [-0.8, 12, 0], mass: 1, color: 'coral', bounce: 0.5 }, { shape: 'ball', size: 0.35, pos: [0.8, 12, 0], mass: 0.2, color: 'sun', bounce: 0.5 }, { shape: 'ball', size: 0.35, pos: [2.4, 12, 0], mass: 0.03, color: 'white', bounce: 0.5 }] },
  'Breaking bridge': { things: [{ id: 'l', size: [0.6, 3, 1.4], pos: [-3.8, 1.5, 0], fixed: true, color: 'ink' }, { id: 'r', size: [0.6, 3, 1.4], pos: [3.8, 1.5, 0], fixed: true, color: 'ink' }, ...[40, 120, 300, 700].map((mass, i) => ({ shape: 'ball', size: 0.3 + i * 0.09, pos: [(i % 2 ? 0.4 : -0.4), 5 + i * 5, 0], mass, color: ['white', 'sun', 'sky', 'coral'][i] }))],
    bars: [{ from: [-3.5, 2.9, 0], to: [3.5, 2.9, 0], width: 1, height: 0.09, material: 'wood', pieces: 16, a: 'l', b: 'r' }] },
  'Hot steel': { things: [-1.6, 1.6].flatMap((z, i) => [{ id: `l${i}`, size: [0.5, 3, 0.8], pos: [-2.75, 1.5, z], fixed: true, color: 'ink' }, { id: `r${i}`, size: [0.5, 3, 0.8], pos: [2.75, 1.5, z], fixed: true, color: 'ink' }, { size: [0.7, 0.5, 0.5], pos: [0, 3.35, z], mass: 300, color: 'sun', friction: 1 }]),
    bars: [-1.6, 1.6].map((z, i) => ({ from: [-2.95, 3.02, z], to: [2.95, 3.02, z], width: 0.4, height: 0.035, material: 'steel', pieces: 14, temp: i ? 850 : 20 })) },
  'Float or sink': { water: { size: [5, 2.6, 2], depth: 1.7 }, things: [['wood', 'box'], ['steel', 'ball'], ['wood', 'ball'], ['glass', 'box'], ['concrete', 'ball']].map(([material, shape], i) => ({ shape, material, size: shape === 'ball' ? 0.32 : [0.6, 0.6, 0.6], pos: [i * 0.95 - 1.9, 3.2 + i * 0.5, 0], color: ['sun', 'ink', 'coral', 'sky', 'white'][i] })) },
  'Wall of water': { water: { size: [8, 3, 1.6], depth: 2.3, part: 0.28 }, things: [0, 1, 2, 3, 4, 5].map(i => ({ material: 'wood', size: [0.5, 0.5, 0.5], pos: [1.4 + (i % 2) * 0.56, 0.25 + Math.floor(i / 2) * 0.51, 0], color: i % 2 ? 'coral' : 'sun' })) },
  'Copper pipe': { tubes: [{ pos: [-1.2, 3.6, 0], radius: 0.34, wall: 0.03, length: 5 }, { pos: [1.2, 3.6, 0], radius: 0.34, wall: 0.03, length: 5 }], things: [{ shape: 'ball', size: 0.27, pos: [-1.2, 6.6, 0], mass: 620, magnet: 1.2, color: 'coral' }, { shape: 'ball', size: 0.27, pos: [1.2, 6.6, 0], mass: 620, color: 'white' }] },
  Magnets: { things: [...Array.from({ length: 9 }, (_, i) => { const a = i * 0.698; return { shape: 'ball', material: 'steel', size: 0.16, pos: [Math.cos(a) * 1.5, 0.16, Math.sin(a) * 1.5], color: 'white', friction: 0.3 }; }), { id: 'big', shape: 'ball', size: 0.45, pos: [0, 0.45, 0], mass: 2900, magnet: 1.3, color: 'coral' }, { shape: 'ball', size: 0.3, pos: [-4, 3, 0.2], mass: 850, magnet: 1.3, axis: [1, 0, 0], color: 'sun', vel: [2.4, 0, 0] }] },
  'Magnetic bottle': { gravity: 0, air: false, coils: [{ pos: [0, 6.2, 0], radius: 1.7, current: 1.2e6 }, { pos: [0, 1.8, 0], radius: 1.7, current: 1.2e6 }], ions: spray() },
  Fan: { fans: [{ pos: [-5, 1.6, 0], dir: [1, 0, 0], width: 1.6, speed: 22 }], things: Array.from({ length: 24 }, (_, i) => ({ size: [0.08, 0.5, 0.5], mass: 0.12, pos: [-1.5 + Math.floor(i / 12) * 1.5, 0.25 + Math.floor(i / 3) % 4 * 0.51, (i % 3 - 1) * 0.55], color: ['white', 'sun', 'coral'][i % 3] })) },
};
export const scenePrompt = (request, current) => `You build scenes for a 3D physics sandbox. Request: ${JSON.stringify(request)}

Reply with JSON only: {"gravity":9.81,"air":true,"wind":[x,y,z] in m/s,"things":[...],"joints":[...]}
Thing: {"id":"a","shape":"box"|"ball","size":[width,height,depth] for a box or a radius for a ball,"pos":[x,y,z],"rot":[degrees x,y,z],"vel":[x,y,z],"spin":[x,y,z] in radians per second,"trail":true to draw its path,"mass":kg,"fixed":false,"friction":0-2,"bounce":0-1,"color":${COLORS.map(c => `"${c}"`).join('|')}}
A thing may also have "material":${Object.keys(MATERIALS).map(k => `"${k}"`).join('|')} (sets its true weight, so leave out mass), "temp":degrees C, "magnet":-1.4 to 1.4 tesla with "axis":[x,y,z], "charge":coulombs up to 0.001.
Optional, next to things: "bars":[{"from":[x,y,z],"to":[x,y,z],"width":m,"height":m,"material":"wood","pieces":12,"a":"id of a thing holding this end","b":"id","pin":true if the ends can swivel,"temp":degrees C}] bend and break; "water":{"at":[x,0,z],"size":[length,height,depth],"depth":how full,"part":0-1 of the length that starts full} is one glass tank; "fans":[{"pos","dir","width","speed" in m/s}]; "coils":[{"pos","axis","radius","current" in amps}]; "tubes":[{"pos","radius","wall","length"}] are upright copper pipes that slow falling magnets; "ions":[{"pos","vel","charge":80}] are charged particles, up to 80; "heatSpeed":1-1000 speeds up cooling.
Joint: {"type":"ball"|"hinge"|"weld","a":"id","b":"id","at":[x,y,z] world position,"axis":[x,y,z] for a hinge}
Units are metres, y is up, the floor is y=0, and pos is the centre. Keep it within 12 m of the middle and under 120 things. Things must not overlap at the start. Jointed parts may touch. Make sure something happens by itself: give something a velocity, or let it fall.
If the request changes the current scene, start from it: ${JSON.stringify(current).slice(0, 9000)}`;
