// Runs the physics checks away from the page, so the sandbox stays smooth.
import R from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs';
import { PHYSICS, check } from '../reality/physics.js';
onmessage = async ({ data }) => {
  try { await R.init(); PHYSICS.forEach((one, i) => postMessage({ i, result: check(R, data.model, one) })); postMessage({ done: true }); } catch (e) { postMessage({ error: String(e?.message ?? e) }); }
};
