// A "0-D" tokamak power-plant model: the kind of quick, whole-machine estimate
// used to choose a design before anyone runs a supercomputer. It answers "could
// this size and magnet work at all?", not "will this exact machine work?".
// Units: metres, tesla, MA, MW, keV, and density in 10^20 per cubic metre.
const PI = Math.PI, MU0 = 4e-7 * PI, KEV = 1.602176634e-16;

export const DESIGN = { // what a designer (or an AI) may choose
  R: { min: 0.5, max: 10, unit: 'm', about: 'major radius: centre of the ring to centre of the plasma' },
  a: { min: 0.1, max: 3.5, unit: 'm', about: 'minor radius: half the width of the plasma' },
  kappa: { min: 1, max: 2, unit: '', about: 'plasma height divided by width, by area' },
  B: { min: 1, max: 16, unit: 'T', about: 'magnetic field at the plasma centre' },
  I: { min: 0.1, max: 25, unit: 'MA', about: 'current in the plasma' },
  fG: { min: 0.1, max: 1, unit: '', about: 'average density as a fraction of the Greenwald limit' },
  T: { min: 3, max: 30, unit: 'keV', about: 'average temperature; 1 keV is 11.6 million °C' },
};
// What nature or engineering decides. Changing these is a claim that needs evidence.
export const ASSUME = {
  H: 1,               // confinement compared with the IPB98(y,2) fit to real tokamaks
  blanket: 0.85,      // m between plasma and inner magnet, needed to breed tritium and shield (ARC study)
  peakN: 1.33, peakT: 2.5, dilution: 0.85, Zeff: 1.5, delta: 0.45, // profile and purity, as in the SPARC physics basis
  sigma: 660e6,       // Pa of stress the magnet structure may carry (ARC study)
  Jcoil: 100e6,       // A/m^2 averaged over the conductor area, assumed
  heatToElectric: 0.4, blanketGain: 1.2, // blanket reactions add heat
  heaterEfficiency: 0.5, plantLoad: 0.07, // share of gross output used for pumps and cooling, assumed
  solenoid: 0.3,      // m of radius left in the middle for the coil that starts the current, assumed
};
export const LIMITS = { Bcoil: 23, q95: 3, betaN: 2.8, fG: 0.9, wall: 4, exhaust: 200, Qmax: 40 };

// D-T fusion rate, m^3/s. Bosch and Hale (1992), 0.2 to 100 keV.
export function reactivity(T) {
  const th = T / (1 - T * (1.51361e-2 + T * (4.60643e-3 - 1.0675e-4 * T)) / (1 + T * (7.51886e-2 + T * (1.35e-2 + 1.366e-5 * T))));
  const x = (34.3827 ** 2 / (4 * th)) ** (1 / 3);
  return 1.17302e-15 * th * Math.sqrt(x / (1124656 * T ** 3)) * Math.exp(-3 * x);
}
// Average over the plasma of f(n, T) with peaked profiles
function overPlasma(n, T, c, f) {
  let s = 0; const N = 60;
  for (let i = 0; i < N; i++) { const u = 1 - (i + 0.5) / N; s += f(n * c.peakN * u ** (c.peakN - 1), T * c.peakT * u ** (c.peakT - 1)); }
  return s / N;
}

export function analyse(d, assume = {}, limits = {}) {
  const c = { ...ASSUME, ...assume }, lim = { ...LIMITS, ...limits }, { R, a, kappa: k, B, I, fG, T } = d, eps = a / R;
  const volume = 2 * PI ** 2 * R * a * a * k, surface = 4 * PI ** 2 * R * a * Math.sqrt((1 + k * k) / 2);
  const n = fG * I / (PI * a * a), nLine = n * (1 + (c.peakN - 1) / 3); // volume average, and the slightly higher average along a line
  const fuel = c.dilution, ions = (1 + fuel) / 2 + 0.02;

  const fusion = volume * overPlasma(n, T, c, (N, t) => (fuel * N * 1e20 / 2) ** 2 * reactivity(t)) * 17.59 * 1.602e-19;
  const alpha = fusion * 0.2, neutron = fusion * 0.8;
  const radiation = volume * overPlasma(n, T, c, (N, t) => 5.35e-3 * c.Zeff * N * N * Math.sqrt(t)); // bremsstrahlung
  const stored = 1.5 * volume * overPlasma(n, T, c, (N, t) => N * t) * (1 + ions) * 1e20 * KEV / 1e6; // MJ

  // Confinement time depends on the power lost, so solve both together: P = W / tau(P)
  const tau1 = c.H * 0.0562 * I ** 0.93 * B ** 0.15 * (10 * nLine) ** 0.41 * R ** 1.97 * 2.5 ** 0.19 * k ** 0.78 * eps ** 0.58;
  const loss = (stored / tau1) ** (1 / 0.31), tau = stored / loss;
  const heating = loss - alpha, Q = heating > 0 ? fusion / heating : Infinity;

  const pressure = overPlasma(n, T, c, (N, t) => N * t) * (1 + ions) * 1e20 * KEV;
  const beta = 100 * pressure / (B * B / (2 * MU0)), betaN = beta * a * B / I;
  const shape = (1 + k * k * (1 + 2 * c.delta ** 2 - 1.2 * c.delta ** 3)) / 2;
  const q95 = 5 * a * a * B / (R * I) * shape * (1.17 - 0.65 * eps) / (1 - eps * eps) ** 2;
  const separatrix = Math.max(0, loss - radiation), exhaust = separatrix * B / R;
  const toH = 0.0488 * nLine ** 0.717 * B ** 0.803 * surface ** 0.941 * 0.8; // power needed to reach good confinement (Martin 2008)

  // Radial build of the inner side: hole, magnet, blanket, plasma. Coil thickness
  // follows Freidberg, Mangiarotti and Minervini (2015).
  const face = R - a - c.blanket, eB = Math.min(0.999, (a + c.blanket) / R), Bcoil = face > 0 ? B * R / face : Infinity;
  const am = B * B / (MU0 * c.sigma) * (2 * eB / (1 + eB) + 0.5 * Math.log((1 + eB) / (1 - eB))), aj = 2 * B / (MU0 * R * c.Jcoil);
  const thick = x => (1 - eB) ** 2 > x ? R * (1 - eB - Math.sqrt((1 - eB) ** 2 - x)) : Infinity;
  const coil = thick(am) + thick(aj), hole = face - coil;

  const heat = neutron * c.blanketGain + alpha + Math.max(0, heating), gross = heat * c.heatToElectric;
  const used = Math.max(0, heating) / c.heaterEfficiency + gross * c.plantLoad, net = gross - used, wall = neutron / surface;

  // Each check is value / limit: 1 or less passes.
  const checks = [
    ['magnet', 'Magnet field at the coil', Bcoil / lim.Bcoil], ['room', 'Room for the inner magnet', hole >= c.solenoid ? c.solenoid / hole : 1 + (c.solenoid - Math.max(hole, -5))],
    ['kink', 'Plasma current stays stable', lim.q95 / q95], ['pressure', 'Plasma pressure stays stable', betaN / lim.betaN], ['density', 'Density limit', fG / lim.fG],
    ['wall', 'Neutron load on the wall', wall / lim.wall], ['exhaust', 'Heat at the exhaust', exhaust / lim.exhaust],
    ['hmode', 'Enough power for good confinement', separatrix > 0 ? toH / separatrix : 9], ['control', 'Heating left for control', heating > 0 ? Q / lim.Qmax : 9],
    ['shape', 'Plasma shape', Math.max(k / 1.85, eps / 0.42)],
  ].map(([id, name, use]) => ({ id, name, use: Number.isFinite(use) ? use : 9, ok: use <= 1 }));
  const width = 2 * (R + a + c.blanket * 1.2 + coil); // across the outside of the magnets
  return { width, volume, surface, n, nLine, fusion, alpha, neutron, radiation, stored, loss, tau, heating, Q, beta, betaN, q95, exhaust, toH, separatrix, wall, Bcoil, coil, hole, gross, net, heat, checks, ok: checks.every(x => x.ok) };
}

// Published machines used to check the model.
export const MACHINES = {
  SPARC: { source: 'Creely et al. 2020; Rodriguez-Fernandez et al. 2020', design: { R: 1.85, a: 0.57, kappa: 1.75, B: 12.2, I: 8.7, fG: 0.37, T: 7.3 }, assume: { blanket: 0.28 }, real: { fusion: 140, Q: 11, tau: 0.77, betaN: 1.0 } },
  ITER: { source: 'IAEA ITER confinement report; Sips et al. 2018', design: { R: 6.2, a: 2, kappa: 1.7, B: 5.3, I: 15, fG: 0.83, T: 8.8 }, assume: { blanket: 1.2, delta: 0.33, peakN: 1.05, peakT: 2.2, dilution: 0.8, Zeff: 1.7 }, real: { fusion: 500, Q: 10, tau: 3.6, betaN: 1.8 } },
  ARC: { source: 'Sorbom et al. 2015', design: { R: 3.3, a: 1.13, kappa: 1.84, B: 9.2, I: 7.8, fG: 0.67, T: 14 }, assume: { H: 1.8, delta: 0.375, peakN: 1.35, peakT: 1.9, Zeff: 1.2 }, real: { fusion: 525, Q: 13.6, betaN: 2.59, q95: 7.2, net: 190 } },
};
