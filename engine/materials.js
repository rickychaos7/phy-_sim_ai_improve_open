// What things are made of, in SI units at room temperature. Sources are in PHYSICS.md.
// E stiffness, yield where metal starts to bend for good, strength where it breaks, stretch
// how far ductile metal goes first, k heat conduction, c heat capacity, glow emissivity.
export const MATERIALS = {
  steel: { density: 7800, E: 200e9, nu: 0.3, yield: 250e6, strength: 400e6, stretch: 0.2, k: 43, c: 466, glow: 0.8, iron: true },
  spring: { density: 7850, E: 200e9, nu: 0.3, yield: 1200e6, strength: 1500e6, stretch: 0.05, k: 43, c: 466, glow: 0.8, iron: true },
  aluminium: { density: 2700, E: 68e9, nu: 0.33, yield: 241e6, strength: 300e6, stretch: 0.1, k: 237, c: 897, glow: 0.2 },
  stainless: { density: 7900, E: 199.5e9, nu: 0.3, yield: 205e6, strength: 515e6, stretch: 0.4, k: 15.1, c: 471, glow: 0.4 }, // AISI 304; not magnetic (austenitic)
  copper: { density: 8920, E: 110e9, nu: 0.34, yield: 117e6, strength: 210e6, stretch: 0.3, k: 401, c: 385, glow: 0.87 },
  wood: { density: 600, E: 10e9, nu: 0.3, strength: 40e6, k: 0.15, c: 1700, glow: 0.9 },
  glass: { density: 2530, E: 65e9, nu: 0.22, strength: 41e6, k: 1.05, c: 840, glow: 0.95 },
  concrete: { density: 2700, E: 30e9, nu: 0.2, strength: 3.5e6, k: 1.2, c: 880, glow: 0.91 },
  rubber: { density: 1100, E: 0.05e9, nu: 0.49, strength: 16e6, k: 0.16, c: 1900, glow: 0.9 },
};
// Hot steel gets weak. Share of its cold strength and stiffness left, EN 1993-1-2 table 3.1.
const HOT = [[20, 1, 1], [100, 1, 1], [200, 1, 0.9], [300, 1, 0.8], [400, 1, 0.7], [500, 0.78, 0.6], [600, 0.47, 0.31], [700, 0.23, 0.13], [800, 0.11, 0.09], [900, 0.06, 0.068], [1000, 0.04, 0.045], [1200, 0.001, 0.001]];
export function hotSteel(T) {
  if (T <= 20) return { strength: 1, stiffness: 1 };
  const i = HOT.findIndex(r => T < r[0]); if (i < 0) return { strength: 0.001, stiffness: 0.001 };
  const a = HOT[i - 1], b = HOT[i], f = (T - a[0]) / (b[0] - a[0]);
  return { strength: a[1] + f * (b[1] - a[1]), stiffness: a[2] + f * (b[2] - a[2]) };
}

// Heat makes things longer. expansion(material, T) is the thermal strain: how much longer a piece is at T °C than
// at 20 °C (0.001 = 0.1% longer). Only materials with a looked-up law expand; the others return 0.
// Steel: EN 1993-1-2, section 3.4.1.1 (as implemented in COMSOL's 'fire effects, thermal elongation' model), 20 to
// 1200 °C, including the flat step from 750 to 860 °C where steel changes its crystal form. Below 20 °C the same
// formula is simply carried on: no measured low-temperature data for structural steel was opened, so cooling
// shrinkage of steel is an assumption (PHYSICS.md).
// Copper: the NIST cryogenic materials fit for OFHC copper (trc.nist.gov/cryogenics), valid 4 to 300 K, curve-fit
// error 10% below 50 K and 5% above; integrated from 20 °C. Above 300 K its value at 300 K is kept (assumed).
const NIST_CU = [-17.9081289, 67.131914, -118.809316, 109.9845997, -53.8696089, 13.30247491, -1.30843441];
export const copperAlpha = K => { const x = Math.log10(Math.min(300, Math.max(4, K))); return 1e-6 * 10 ** NIST_CU.reduce((s, c, i) => s + c * x ** i, 0); };
const CU = (() => { // strain at every whole kelvin from 0 to 300, from 293.15 K, by the trapezoid rule on 0.01 K steps
  const t = new Float64Array(301), at = K => { let s = 0; const n = Math.max(1, Math.round(Math.abs(K - 293.15) * 100)), d = (K - 293.15) / n; for (let i = 0; i < n; i++) s += (copperAlpha(293.15 + d * i) + copperAlpha(293.15 + d * (i + 1))) / 2 * d; return s; };
  for (let K = 0; K <= 300; K++) t[K] = at(K); return t;
})();
// Stainless steel (AISI 304): the NIST cryogenic materials fit (trc.nist.gov/cryogenics, 304 Stainless), valid 4 to
// 300 K, curve-fit error 5%: 1e5 (L - L293) / L293 = a + b T + c T^2 + d T^3 + e T^4 above 23 K, -300.04 below.
// Re-based to 20 °C. Above 300 K its slope at 300 K is carried on (assumed).
const NIST_SS = [-2.9554e2, -3.9811e-1, 9.2683e-3, -2.0261e-5, 1.7127e-8];
const ssStrain = K => K < 23 ? -300.04e-5 : 1e-5 * NIST_SS.reduce((s, c, i) => s + c * Math.min(K, 300) ** i, 0) + (K > 300 ? 1e-5 * NIST_SS.reduce((s, c, i) => s + i * c * 300 ** (i - 1), 0) * (K - 300) : 0);
// Its stiffness also changes with temperature: NIST's two Young's-modulus fits (5 to 57 K and 57 to 293 K, error 1%),
// as a share of the value at 20 °C (199.5 GPa). Above 20 °C it is kept at 1 (no hot-stainless law yet).
const NIST_SSE = [[2.098145e2, 1.217019e-1, -1.146999e-2, 3.605430e-4, -3.017900e-6], [2.100593e2, 1.534883e-1, -1.617390e-3, 5.117060e-6, -6.154600e-9]];
const ssE = K => NIST_SSE[K < 57 ? 0 : 1].reduce((s, c, i) => s + c * Math.max(5, K) ** i, 0);
export const stainlessStiffness = T => { const K = T + 273.15; return K >= 293.15 ? 1 : ssE(K) / ssE(293.15); };
export function expansion(material, T) {
  if (material === 'stainless') return (1 + ssStrain(T + 273.15)) / (1 + ssStrain(293.15)) - 1;
  if (material === 'steel' || material === 'spring') {
    if (T <= 750) return 1.2e-5 * T + 0.4e-8 * T * T - 2.416e-4;
    return T <= 860 ? 1.1e-2 : 2e-5 * T - 6.2e-3;
  }
  if (material === 'copper') {
    const K = T + 273.15; if (K >= 300) return CU[300] + copperAlpha(300) * (K - 300);
    const i = Math.max(0, Math.floor(K)), f = Math.max(0, K) - i; return CU[i] + f * (CU[Math.min(300, i + 1)] - CU[i]);
  }
  return 0;
}
