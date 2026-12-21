// A scene is plain JSON: a list of things and joints. The presets, the
// buttons and any AI all build scenes with this one format.
import { SimWorld } from './world.js';

export const COLORS = ['coral', 'white', 'ink', 'sun', 'sky'];
const num = (v, lo, hi, d) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
const vec = (a, lo, hi, d) => Array.isArray(a) && a.length === 3 ? a.map((v, i) => num(v, lo, hi, d[i])) : d;

// Anything can be handed in; only safe, sensible values come out.
export function cleanScene(raw) {
  if (!raw || !Array.isArray(raw.things) || !raw.things.length) throw new Error('the scene has no things in it');
  const ids = new Set();
  const things = raw.things.slice(0, 220).map((t, i) => {
    const id = String(t.id ?? `t${i}`).slice(0, 40), ball = t.shape === 'ball'; ids.add(id);
    return { id, shape: ball ? 'ball' : 'box', size: ball ? num(t.size, 0.01, 6, 0.3) : vec(t.size, 0.02, 40, [0.5, 0.5, 0.5]),
      pos: vec(t.pos, -60, 60, [0, 3, 0]), rot: vec(t.rot, -360, 360, [0, 0, 0]), vel: vec(t.vel, -60, 60, [0, 0, 0]), spin: vec(t.spin, -400, 400, [0, 0, 0]), steel: t.steel === true, trail: t.trail === true,
      mass: num(t.mass, 0.0001, 10000, 1), fixed: t.fixed === true, friction: num(t.friction, 0, 2, 0.5), bounce: num(t.bounce, 0, 1, 0.1),
      color: COLORS.includes(t.color) ? t.color : COLORS[i % 2] };
  });
  const joints = (Array.isArray(raw.joints) ? raw.joints : []).slice(0, 150)
    .filter(j => j && ids.has(String(j.a)) && ids.has(String(j.b)) && String(j.a) !== String(j.b))
    .map(j => ({ type: ['hinge', 'weld'].includes(j.type) ? j.type : 'ball', a: String(j.a), b: String(j.b), at: vec(j.at, -60, 60, [0, 0, 0]), axis: vec(j.axis, -1, 1, [0, 0, 1]) }));
  return { gravity: num(raw.gravity, 0, 30, 9.81), air: raw.air !== false, wind: vec(raw.wind, -30, 30, [0, 0, 0]), things, joints };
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
  spin: t.spin && { x: t.spin[0], y: t.spin[1], z: t.spin[2] }, steel: t.steel, mass: t.mass, fixed: t.fixed, friction: t.friction, bounce: t.bounce, fast: true });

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
  return { sim, placed };
}

const tower = () => { const t = []; for (let y = 0; y < 7; y++) for (let x = 0; x < 3; x++) for (let z = 0; z < 2; z++) t.push({ shape: 'box', size: [0.78, 0.78, 0.78], pos: [x * 0.8 + 1.2, 0.39 + y * 0.78, z * 0.8 - 0.4], color: (x + y + z) % 3 ? 'white' : 'sun', friction: 0.6 }); return t; };
const dominoes = () => { const t = []; for (let i = 0; i < 46; i++) { const a = i * 0.155, r = 4.6 - i * 0.045; t.push({ shape: 'box', size: [0.14, 1.1, 0.55], pos: [Math.cos(a) * r, 0.55, Math.sin(a) * r], rot: [0, -a * 180 / Math.PI + 90, 0], color: i % 6 ? 'white' : 'coral', mass: 0.5 }); } return t; };
export const PRESETS = {
  'Wrecking ball': { things: [...tower(), { id: 'beam', shape: 'box', size: [0.5, 0.3, 3], pos: [-0.6, 8.6, 0], fixed: true, color: 'ink' }, { id: 'arm', shape: 'box', size: [0.09, 5.6, 0.09], pos: [-3.4, 8.6, 0], rot: [0, 0, -90], color: 'ink', mass: 4 }, { id: 'ball', shape: 'ball', size: 0.75, pos: [-6.2, 8.6, 0], color: 'coral', mass: 90 }],
    joints: [{ type: 'ball', a: 'beam', b: 'arm', at: [-0.6, 8.6, 0] }, { type: 'weld', a: 'arm', b: 'ball', at: [-6.2, 8.6, 0] }] },
  Dominoes: { things: [...dominoes(), { shape: 'ball', size: 0.32, pos: [4.6, 1.0, -0.75], vel: [0, 0, 5], mass: 1.5, color: 'sun' }] },
  Catapult: { things: [{ id: 'base', shape: 'box', size: [0.5, 1, 1.4], pos: [-2, 0.5, 0], fixed: true, color: 'ink' }, { id: 'plank', shape: 'box', size: [6, 0.14, 1], pos: [-2, 1.08, 0], mass: 4, color: 'white', friction: 0.9 }, { id: 'shot', shape: 'ball', size: 0.3, pos: [-4.7, 1.46, 0], mass: 1, color: 'coral', friction: 0.9 }, { shape: 'box', size: [1, 1, 1], pos: [0.3, 7, 0], mass: 25, color: 'sun' }, ...tower().filter(t => t.pos[1] < 4.7 && t.pos[0] < 1.5).map(t => ({ ...t, mass: 0.12, pos: [t.pos[0] - 9, t.pos[1], t.pos[2]] }))].map(t => ({ ...t, pos: [t.pos[0] + 4, t.pos[1], t.pos[2]] })),
    joints: [{ type: 'hinge', a: 'base', b: 'plank', at: [2, 1.08, 0], axis: [0, 0, 1] }] },
  Curveballs: { things: [['coral', 30], ['white', 0], ['sun', -30]].map(([color, w], i) => ({ shape: 'ball', size: 0.2, pos: [-11, 2.6, (i - 1) * 1.1], vel: [21, 5, 0], spin: [0, 0, w], mass: 1, color, trail: true, bounce: 0.3 })) },
  'Steel balls': { things: [...[0.5, 2, 5, 9].map((h, i) => ({ shape: 'ball', size: 0.4, pos: [i * 2 - 3, h + 0.4, 0], mass: 2100, color: ['white', 'sun', 'coral', 'ink'][i], steel: true, trail: true }))] },
  'Drop race': { things: [{ shape: 'ball', size: 0.35, pos: [-2.4, 12, 0], mass: 1400, color: 'ink', bounce: 0.5 }, { shape: 'ball', size: 0.35, pos: [-0.8, 12, 0], mass: 1, color: 'coral', bounce: 0.5 }, { shape: 'ball', size: 0.35, pos: [0.8, 12, 0], mass: 0.2, color: 'sun', bounce: 0.5 }, { shape: 'ball', size: 0.35, pos: [2.4, 12, 0], mass: 0.03, color: 'white', bounce: 0.5 }] },
};
export const scenePrompt = (request, current) => `You build scenes for a 3D physics sandbox. Request: ${JSON.stringify(request)}

Reply with JSON only: {"gravity":9.81,"air":true,"wind":[x,y,z] in m/s,"things":[...],"joints":[...]}
Thing: {"id":"a","shape":"box"|"ball","size":[width,height,depth] for a box or a radius for a ball,"pos":[x,y,z],"rot":[degrees x,y,z],"vel":[x,y,z],"spin":[x,y,z] in radians per second,"trail":true to draw its path,"mass":kg,"fixed":false,"friction":0-2,"bounce":0-1,"color":${COLORS.map(c => `"${c}"`).join('|')}}
Joint: {"type":"ball"|"hinge"|"weld","a":"id","b":"id","at":[x,y,z] world position,"axis":[x,y,z] for a hinge}
Units are metres, y is up, the floor is y=0, and pos is the centre. Keep it within 12 m of the middle and under 120 things. Things must not overlap at the start. Jointed parts may touch. Make sure something happens by itself: give something a velocity, or let it fall.
If the request changes the current scene, start from it: ${JSON.stringify(current).slice(0, 9000)}`;
