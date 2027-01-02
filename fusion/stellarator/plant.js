// A whole-plant estimate for a stellarator: a machine whose twisted magnets shape
// the plasma, so no large current has to be driven through it. It uses the same
// physics, blanket, shield and power accounting as ../tokamak.js, and magnet sets
// designed with SIMSOPT (magnets.json).
import { ASSUME, LIMITS, overPlasma, breeding, magnetFlux, plantUse } from '../tokamak.js';

export const SHAPE = { // from the target plasmas of Landreman and Paul; twist is field-line turns per lap
  QA: { aspect: 5.94, twist: 0.42, kappa: 1 }, QH: { aspect: 8.02, twist: 1.24, kappa: 1 },
  // QH5: the four-fold plasma of Landreman, Buller and Drevlak (2022), shaped at 5% pressure with its own bootstrap
  // current. Aspect measured the same way as the others (coils.py); twist at two thirds of the radius from its VMEC file.
  // The 4% pressure limit below still applies to it: its stability at full pressure has not been checked.
  QH5: { aspect: 6.55, twist: 1.11, kappa: 1 },
};
export const DESIGN = {
  R: { min: 3, max: 25, unit: 'm', about: 'major radius' }, B: { min: 2, max: 12, unit: 'T', about: 'field in the plasma' },
  n: { min: 0.3, max: 5, unit: '10^20/m^3', about: 'average density' }, T: { min: 3, max: 20, unit: 'keV', about: 'average temperature' },
  breed: { min: 0, max: 0.6, unit: 'm', about: 'fuel-making salt layer' }, be: { min: 0.01, max: 0.05, unit: 'm', about: 'beryllium layer' }, shield: { min: 0.05, max: 0.7, unit: 'm', about: 'tungsten boride shield' },
};
export const STELL = { ...ASSUME, H: 1, radShare: 0.6, J: 100e6 /* A/m^2 through the winding itself, assumed */, steel: 2 /* steel round each coil, in units of energy / stress; frame.py gives about 1 at best and 1.9 with bending */, shell: 0.04 /* depth of the outer steel lattice over R */, pulsedCoils: 0, clearance: 0.05, peakN: 1.35, peakT: 2.2, Zeff: 1.3 };
export const SLIMITS = { Bcoil: LIMITS.Bcoil, beta: 4, wall: LIMITS.wall, tritium: LIMITS.tritium, magnetYears: LIMITS.magnetYears, sudo: 1.5, lost: 0.05, net: 50 };

export function analyse(d, magnet, assume = {}, limits = {}) {
  const c = { ...STELL, ...assume }, lim = { ...SLIMITS, ...limits }, sh = c.shape ?? SHAPE[magnet.shape], { R, B, n, T } = d, a = c.a ?? R / sh.aspect;
  const volume = 2 * Math.PI ** 2 * R * a * a, surface = 4 * Math.PI ** 2 * R * a * 1.15; // a twisted surface is somewhat larger than a plain ring
  const fuel = c.dilution, ions = (1 + fuel) / 2 + 0.02, p = overPlasma(n, T, c, { a, R, B, kappa: 1 });
  const fusion = volume * p.fusion * (fuel * 1e20 / 2) ** 2 * 17.59 * 1.602e-19, alpha = 0.2 * fusion * (1 - (magnet.lost ?? 0)), neutron = 0.8 * fusion;
  const radiation = volume * (5.35e-3 * c.Zeff * p.brems + p.tungsten * c.tungsten * 1e34 + 6.25e-3 * B * B * p.sync);
  const stored = 1.5 * volume * p.nT * (1 + ions) * 1.602e-2, beta = 100 * p.nT * (1 + ions) * 1.602e4 / (B * B / (8e-7 * Math.PI));
  // ISS04, the standard fit to how long stellarators hold heat (Yamada et al. 2005)
  const tau1 = c.H * 0.134 * a ** 2.28 * R ** 0.64 * (10 * n * (1 + (c.peakN - 1) / 3)) ** 0.54 * B ** 0.84 * sh.twist ** 0.41;
  const lossFit = (stored / tau1) ** (1 / 0.39), tau = stored / lossFit, loss = lossFit + c.radShare * radiation, heating = Math.max(0, loss - alpha);
  const sudo = 2.5 * Math.sqrt(loss * B / (R * a * a)) / 10; // Sudo density limit, 10^20
  // Will the blanket, shield and half a magnet fit between plasma and coil centre?
  // Steel: the virial theorem says volume >= magnetic energy / stress (energy.py), for bars that only pull.
  // frame.py finds the real need: about 3.5 times that at best, most of it in a lattice outside the coils.
  const amps = magnet.current * B * R, winding = Math.sqrt(amps / c.J / Math.PI);
  const energy = (magnet.energy[0] - magnet.energy[1] * Math.log(winding / R)) * B * B * R ** 3, steelArea = c.steel * energy / c.sigma / (magnet.length * magnet.total * R), r = Math.sqrt(winding ** 2 + steelArea / Math.PI);
  const blanket = c.vessel + (d.be - 0.01) + d.breed + d.shield, need = blanket + r + c.clearance;
  const Bcoil = B * (magnet.peak[0] + magnet.peak[1] / (winding / R)), tbr = breeding(d.breed, d.be) * c.tritiumLosses;
  const years = c.fluence / (magnetFlux(R, a, d.breed, d.shield) * fusion / (17.59 * 1.602e-19) * 3.156e7), wall = neutron / surface;
  const heat = neutron * c.blanketGain + 0.2 * fusion + heating, gross = heat * c.heatToElectric, net = gross - plantUse(c, heat, heating);
  const checks = [
    ['gap', 'Blanket and shield fit under the magnets', need / (magnet.gap * R)], ['spacing', 'Magnets do not touch', 2 * r / (magnet.spacing * R)], ['magnet', 'Magnet field at the coil', Bcoil / lim.Bcoil],
    ['pressure', 'Plasma pressure stays stable', beta / lim.beta], ['density', 'Density limit', n / (lim.sudo * sudo)], ['fast', 'Fast helium is held', (magnet.lost ?? 0) / lim.lost],
    ['wall', 'Neutron load on the wall', wall * 1.5 / lim.wall], ['tritium', 'Makes enough of its own fuel', lim.tritium / tbr], ['magnetlife', 'Magnets last 10 years of full power', lim.magnetYears / years],
  ].map(([id, name, use]) => ({ id, name, use: Number.isFinite(use) ? use : 9, ok: use <= 1 }));
  const steelTonnes = magnet.frame ? [magnet.frame.total, 2 * magnet.frame.total].map(k => k * energy / c.sigma * 7.8) : null; // least, and with bending
  const width = 2 * ((magnet.reach ?? 1 + a / R + need / R) * R + r + c.shell * R) /* reach: how far out the twisted coils really swing, over R; found when we built the ring in CAD */, short = Math.max(0, 1 - net / lim.net);
  return { width, a, volume, fusion, alpha, neutron, radiation, stored, loss, lossFit, tau, heating, Q: heating > 0 ? fusion / heating : Infinity, beta, sudo, need, blanket, coilRadius: r, winding, energy, steelTonnes, Bcoil, tbr, years, wall, heat, gross, net, checks, works: !short && checks.every(x => x.ok), miss: short + checks.reduce((s, x) => s + Math.max(0, x.use - 1), 0) };
}
const bellOf = q => () => Math.sqrt(-2 * Math.log(1 - q())) * Math.cos(2 * Math.PI * q());
// One possible world: how nature and engineering might really turn out
export const world = q => { const b = bellOf(q); return [
  { H: Math.exp(0.2 * b()), peakT: 2.2 + 0.2 * b(), dilution: Math.min(0.98, 0.85 + 0.05 * b()), Zeff: 1.3 + 0.2 * Math.abs(b()), radShare: Math.min(1, q(0, 1.25)), tungsten: 1.5e-5 * Math.exp(0.7 * b()), steel: 2 * Math.exp(0.2 * b()), fluence: 3e18 * Math.exp(0.5 * b()), tritiumLosses: 0.95 + 0.02 * b(), fixedLoad: 60 * Math.exp(0.2 * b()), pumps: 0.085 * Math.exp(0.2 * b()) },
  { beta: Math.max(1.5, 4 + 0.8 * b()), Bcoil: 23, sudo: 1.5 * Math.exp(0.15 * b()) }]; };
// Operators may change density and temperature; the hardware is fixed.
export function operate(d, magnet, assume, limits) {
  let best = null;
  for (const t of [1, 0.85, 1.15, 0.7, 1.3, 1.5]) for (const n of [1, 0.85, 1.15, 0.7, 1.3, 0.55]) { const r = analyse({ ...d, T: d.T * t, n: d.n * n }, magnet, assume, limits); if (r.works) return r; if (!best || r.miss < best.miss) best = r; }
  return best;
}
// steelScale > 1 asks how the chance falls if real structures need more steel than assumed.
export function chance(d, magnet, q, worlds = 200, steelScale = 1) { let k = 0; for (let i = 0; i < worlds; i++) { const [a, l] = world(q); a.steel *= steelScale; if (operate(d, magnet, a, l).works) k++; } return k / worlds; }

// Look for the machine most likely to work (aim 'chance') or the smallest reliable one ('size').
const cut = (k, v) => Number(Math.min(DESIGN[k].max, Math.max(DESIGN[k].min, v)).toPrecision(4));
export function search(magnet, q, { aim = 'chance', tries = 300, worlds = 60, start, sure = 0.86, widest = 30 } = {}) {
  const seed = Math.floor(q() * 1e9), dice = () => { let a = seed; return (lo = 0, hi = 1) => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return lo + (hi - lo) * (((t ^ t >>> 14) >>> 0) / 4294967296); }; };
  const rate = d => { const r = analyse(d, magnet), m = operate(d, magnet); if (!m.works || r.width > widest) return { d, p: 0, width: r.width, score: 5000 + 1000 * m.miss + 1000 * Math.max(0, r.width / widest - 1) }; const p = chance(d, magnet, dice(), worlds); return { d, p, width: r.width, score: aim === 'size' && p >= sure ? r.width : 1000 * (2 - p) + r.width * 0.1 }; };
  let best = null;
  for (let i = 0; i < (start ? 1 : 400); i++) { const d = start ?? Object.fromEntries(Object.entries(DESIGN).map(([k, l]) => [k, cut(k, q(l.min, l.max))])), m = analyse(d, magnet).miss; if (!best || m < best.m) best = { d, m }; }
  best = rate(best.d); let size = 0.12;
  for (let i = 0; i < tries; i++) { const d = { ...best.d }; for (const k in DESIGN) if (q() < 0.45) d[k] = cut(k, d[k] * Math.exp(size * q(-1, 1))); const r = rate(d); if (r.score < best.score) { best = r; size = Math.min(0.2, size * 1.15); } else size = Math.max(0.01, size * 0.985); }
  return best;
}
