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
  breed: { min: 0, max: 0.4, unit: 'm', plantOnly: true, about: 'thickness of the lithium salt (FLiBe) layer on the inner side, which makes tritium fuel' },
  be: { min: 0.01, max: 0.05, unit: 'm', plantOnly: true, about: 'thickness of the beryllium layer, which multiplies neutrons so that more fuel is made' },
  shield: { min: 0.05, max: 0.6, unit: 'm', plantOnly: true, about: 'thickness of the tungsten boride (W2B5) shield protecting the inner magnet' },
};
// What nature or engineering decides. Changing these is a claim that needs evidence.
export const ASSUME = {
  H: 1,               // confinement compared with the chosen scaling
  scaling: 'ITPA20',  // which fit to real tokamaks to use, see SCALINGS
  radShare: 0.6,      // share of radiated power that counts as an extra loss (Lux et al.)
  tungsten: 1.5e-5,   // tungsten atoms per electron in the plasma, as in the open SPARC case
  blanket: null,      // m between plasma and inner magnet; null means vessel + breed + shield
  vessel: 0.13,       // m: 5 cm gap and the 8 cm layered vessel of the ARC study
  outer: 1.03,        // m on the outer side: gap, vessel, 60 cm of salt and 30 cm of shield
  tritiumLosses: 0.95, // our ideal geometry breeds about 5% more than the detailed ARC studies found
  fluence: 3e18,      // fast neutrons per cm^2 that REBCO magnets are assumed to survive (ARC study)
  peakN: 1.33, peakT: 2.5, dilution: 0.85, Zeff: 1.5, delta: 0.45, // profile and purity, as in the SPARC physics basis
  sigma: 660e6,       // Pa of stress the magnet structure may carry (ARC study)
  Jcoil: 100e6,       // A/m^2 averaged over the conductor area, assumed
  heatToElectric: 0.4, blanketGain: 1.2, // blanket reactions add heat
  heaterEfficiency: 0.5,
  pumps: 0.085, fixedLoad: 60, pulsedCoils: 34, // plant electricity use, see plantUse()
  coilMargin: 1.4,    // PROCESS found 1.37 times our allowed stress in a coil sized by the simple formula
  solenoid: 0.3,      // m of radius left in the middle for the coil that starts the current, assumed
};
export const LIMITS = { Bcoil: 23, q95: 3, betaN: 2.8, fG: 0.9, wall: 4, exhaust: 200, Qmax: 40, tritium: 1.05, magnetYears: 10 };

// How long real tokamaks hold their heat, fitted to large databases: constant, then
// the powers of current, field, density, loss power, size, 1+triangularity, height, a/R and fuel mass.
export const SCALINGS = {
  IPB98: [0.0562, 0.93, 0.15, 0.41, -0.69, 1.97, 0, 0.78, 0.58, 0.19],        // ITER Physics Basis, 1999
  ITPA20: [0.053, 0.98, 0.22, 0.24, -0.669, 1.71, 0.36, 0.80, 0.35, 0.20],    // Verdoolaege et al. 2021, all H-modes
  'ITPA20-IL': [0.067, 1.29, -0.13, 0.15, -0.644, 1.19, 0.56, 0.67, 0, 0.30], // the same, ITER-like plasmas only
  'high-Z': [0.189, 1.485, -0.356, 0.018, -0.6077, 0.671, 0, 0, 0, 0.312],    // the same, metal walls only
};
// Heat radiated by tungsten, W m^3. Mavrin (2018) fit, T in keV.
export function tungstenCooling(T) {
  const x = Math.log10(Math.max(T, 0.1)), c = T < 1.5 ? [-30.374, 0.38304, -0.95126, -1.0311, -0.10103] : T < 4 ? [-30.238, -2.9208, 22.824, -63.303, 51.849] : [-32.153, 5.2499, -6.274, 2.6627, -0.36759];
  return 10 ** c.reduceRight((a, k) => a * x + k, 0);
}

// D-T fusion rate, m^3/s. Bosch and Hale (1992), 0.2 to 100 keV.
export function reactivity(T) {
  const th = T / (1 - T * (1.51361e-2 + T * (4.60643e-3 - 1.0675e-4 * T)) / (1 + T * (7.51886e-2 + T * (1.35e-2 + 1.366e-5 * T))));
  const x = (34.3827 ** 2 / (4 * th)) ** (1 / 3);
  return 1.17302e-15 * th * Math.sqrt(x / (1124656 * T ** 3)) * Math.exp(-3 * x);
}
// Fits to our own 3-D neutron transport runs: see fusion/neutronics/. Thicknesses in m.
export const breeding = (breed, be = 0.01) => 1.14 - 0.28 * Math.exp(-breed / 0.106) + 4.5 * (be - 0.01); // tritium made per neutron, ideal geometry
// Fast neutrons (above 0.1 MeV) per cm^2 at the hottest spot of the inner magnet, per fusion neutron
export const magnetFlux = (R, a, breed, shield) => Math.exp(-11.851 - 8.291 * breed - 15.077 * shield - 9.780 * shield * shield) / (R * a);
// Averages over the plasma, with peaked profiles, of everything that depends on n and T
export function overPlasma(n, T, c, { a, R, B, kappa }) {
  const N = 30, o = { fusion: 0, brems: 0, tungsten: 0, sync: 0, nT: 0 };
  // Electrons circling the field also radiate: Stott (2005), 80% reflected by the wall
  const Ks = (0.5 + 3.87 + 1.46) ** -0.79 * 2.48 ** 1.36 * 2 ** 2.14 * (2 ** 1.53 + 1.87 - 0.16) ** -1.33, Gs = 0.93 * (1 + 0.85 * Math.exp(-0.82 * R / a));
  for (let i = 0; i < N; i++) {
    const u = 1 - (i + 0.5) / N, ne = n * c.peakN * u ** (c.peakN - 1), t = T * c.peakT * u ** (c.peakT - 1);
    o.fusion += ne * ne * reactivity(t); o.nT += ne * t; o.tungsten += ne * ne * tungstenCooling(t);
    o.brems += ne * ne * Math.sqrt(t) * (1 + 2 * t / 511) * (1 + 2 / c.Zeff * (1 - 1 / (1 + t / 511)));
    o.sync += ne * t * 6.86e-5 * kappa ** -0.21 * (16 + t) ** 2.61 * ((6040 * a * ne / B / 0.2) ** 0.41 + 0.12 * t) ** -1.51 * Ks * Gs;
  }
  for (const k in o) o[k] /= N;
  return o;
}

// Electricity the plant itself uses, MW. Taken from running our best tokamak through
// PROCESS, the UK Atomic Energy Authority's code: cooling pumps 36 MW for 418 MW of
// heat; tritium plant 15, buildings and services 30, toroidal magnet supplies 5; and
// 34 for the pulsed coils only a tokamak needs. Cryogenics is our guess of 10 MW at
// 20 K; PROCESS gave 38 MW for colder 4.5 K magnets.
export const plantUse = (c, heat, heating) => Math.max(0, heating) / c.heaterEfficiency + c.pumps * heat + c.fixedLoad + c.pulsedCoils;

export function analyse(d, assume = {}, limits = {}) {
  const c = { ...ASSUME, ...assume }, lim = { ...LIMITS, ...limits }, { R, a, kappa: k, B, I, fG, T } = d, eps = a / R;
  const volume = 2 * PI ** 2 * R * a * a * k, surface = 4 * PI ** 2 * R * a * Math.sqrt((1 + k * k) / 2);
  const n = fG * I / (PI * a * a), nLine = n * (1 + (c.peakN - 1) / 3); // volume average, and the slightly higher average along a line
  const fuel = c.dilution, ions = (1 + fuel) / 2 + 0.02;

  const p = overPlasma(n, T, c, d);
  const fusion = volume * p.fusion * (fuel * 1e20 / 2) ** 2 * 17.59 * 1.602e-19;
  const alpha = fusion * 0.2, neutron = fusion * 0.8;
  const radiation = volume * (5.35e-3 * c.Zeff * p.brems + p.tungsten * c.tungsten * 1e34 + 6.25e-3 * B * B * p.sync); // MW
  const stored = 1.5 * volume * p.nT * (1 + ions) * 1e20 * KEV / 1e6; // MJ

  // Confinement time depends on the power lost, so solve both together: P = W / tau(P).
  // Then add the share of radiated power that the fit does not already include.
  const [C, xI, xB, xn, xP, xR, xd, xk, xe, xM] = SCALINGS[c.scaling];
  const tau1 = c.H * C * I ** xI * B ** xB * (10 * nLine) ** xn * R ** xR * (1 + c.delta) ** xd * k ** xk * eps ** xe * 2.5 ** xM;
  const lossFit = (stored / tau1) ** (1 / (1 + xP)), tau = stored / lossFit, loss = lossFit + c.radShare * radiation;
  const heating = loss - alpha, Q = heating > 0 ? fusion / heating : Infinity;

  const pressure = p.nT * (1 + ions) * 1e20 * KEV;
  const beta = 100 * pressure / (B * B / (2 * MU0)), betaN = beta * a * B / I;
  const shape = (1 + k * k * (1 + 2 * c.delta ** 2 - 1.2 * c.delta ** 3)) / 2;
  const q95 = 5 * a * a * B / (R * I) * shape * (1.17 - 0.65 * eps) / (1 - eps * eps) ** 2;
  const separatrix = Math.max(0, loss - radiation), exhaust = separatrix * B / R;
  const toH = 0.0488 * nLine ** 0.717 * B ** 0.803 * surface ** 0.941 * 0.8; // power needed to reach good confinement (Martin 2008)

  // Radial build of the inner side: hole, magnet, blanket, plasma. Coil thickness
  // follows Freidberg, Mangiarotti and Minervini (2015).
  const own = c.blanket === null, blanket = own ? c.vessel + (d.be - 0.01) + d.breed + d.shield : c.blanket, outside = own ? c.outer + (d.be - 0.01) : 1.2 * blanket;
  const face = R - a - blanket, eB = Math.min(0.999, (a + blanket) / R), Bcoil = face > 0 ? B * R / face : Infinity;
  const am = B * B / (MU0 * c.sigma / c.coilMargin) * (2 * eB / (1 + eB) + 0.5 * Math.log((1 + eB) / (1 - eB))), aj = 2 * B / (MU0 * R * c.Jcoil);
  const thick = x => (1 - eB) ** 2 > x ? R * (1 - eB - Math.sqrt((1 - eB) ** 2 - x)) : Infinity;
  const coil = thick(am) + thick(aj), hole = face - coil;

  const heat = neutron * c.blanketGain + alpha + Math.max(0, heating), gross = heat * c.heatToElectric;
  const net = gross - plantUse(c, heat, heating), wall = neutron / surface;

  // Fuel and magnet life, only where the design has its own breeding layers
  const tbr = own ? breeding(d.breed, d.be) * c.tritiumLosses : null;
  const years = own ? c.fluence / (magnetFlux(R, a, d.breed, d.shield) * fusion / (17.59 * 1.602e-19) * 3.156e7) : null;

  // Each check is value / limit: 1 or less passes.
  const checks = [
    ['magnet', 'Magnet field at the coil', Bcoil / lim.Bcoil], ['room', 'Room for the inner magnet', hole >= c.solenoid ? c.solenoid / hole : 1 + (c.solenoid - Math.max(hole, -5))],
    ['kink', 'Plasma current stays stable', lim.q95 / q95], ['pressure', 'Plasma pressure stays stable', betaN / lim.betaN], ['density', 'Density limit', fG / lim.fG],
    ['wall', 'Neutron load on the wall', wall / lim.wall], ['exhaust', 'Heat at the exhaust', exhaust / lim.exhaust],
    ['hmode', 'Enough power for good confinement', separatrix > 0 ? toH / separatrix : 9], ['control', 'Heating left for control', heating > 0 ? Q / lim.Qmax : 9],
    ...(own ? [['tritium', 'Makes enough of its own fuel', lim.tritium / tbr], ['magnetlife', `Magnets last ${lim.magnetYears} years of full power`, lim.magnetYears / years]] : []),
    ['shape', 'Plasma shape', Math.max(k / 1.85, eps / 0.42)],
  ].map(([id, name, use]) => ({ id, name, use: Number.isFinite(use) ? use : 9, ok: use <= 1 }));
  const width = 2 * (R + a + outside + coil); // across the outside of the magnets
  return { width, blanket, outside, tbr, years, volume, surface, n, nLine, fusion, alpha, neutron, radiation, stored, loss, tau, heating, Q, beta, betaN, q95, exhaust, toH, separatrix, wall, Bcoil, coil, hole, gross, net, heat, checks, ok: checks.every(x => x.ok) };
}

// Published machines used to check the model. Each uses the confinement fit and the
// radiation rule its own designers used: ITER's 87 MW loss excludes radiation, SPARC's does not.
export const MACHINES = {
  SPARC: { source: 'Creely et al. 2020; Rodriguez-Fernandez et al. 2020', design: { R: 1.85, a: 0.57, kappa: 1.75, B: 12.2, I: 8.7, fG: 0.37, T: 7.3 }, assume: { blanket: 0.28, scaling: 'IPB98', radShare: 0 }, real: { fusion: 140, Q: 11, tau: 0.77, betaN: 1.0 } },
  ITER: { source: 'IAEA ITER confinement report; Sips et al. 2018', design: { R: 6.2, a: 2, kappa: 1.7, B: 5.3, I: 15, fG: 0.83, T: 8.8 }, assume: { blanket: 1.2, scaling: 'IPB98', radShare: 1, delta: 0.33, peakN: 1.05, peakT: 2.2, dilution: 0.8, Zeff: 1.7 }, real: { fusion: 500, Q: 10, tau: 3.6, betaN: 1.8 } },
  ARC: { source: 'Sorbom et al. 2015', design: { R: 3.3, a: 1.13, kappa: 1.84, B: 9.2, I: 7.8, fG: 0.67, T: 14 }, assume: { blanket: 0.85, scaling: 'IPB98', radShare: 0, H: 1.8, delta: 0.375, peakN: 1.35, peakT: 1.9, Zeff: 1.2 }, real: { fusion: 525, Q: 13.6, betaN: 2.59, q95: 7.2, net: 190 } },
};
