// What things are made of, in SI units at room temperature. Sources are in PHYSICS.md.
// E stiffness, yield where metal starts to bend for good, strength where it breaks, stretch
// how far ductile metal goes first, k heat conduction, c heat capacity, glow emissivity.
export const MATERIALS = {
  steel: { density: 7800, E: 200e9, nu: 0.3, yield: 250e6, strength: 400e6, stretch: 0.2, k: 43, c: 466, glow: 0.8, iron: true },
  spring: { density: 7850, E: 200e9, nu: 0.3, yield: 1200e6, strength: 1500e6, stretch: 0.05, k: 43, c: 466, glow: 0.8, iron: true },
  aluminium: { density: 2700, E: 68e9, nu: 0.33, yield: 241e6, strength: 300e6, stretch: 0.1, k: 237, c: 897, glow: 0.2 },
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
