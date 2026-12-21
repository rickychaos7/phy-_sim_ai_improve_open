import R from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs';
import { average, rng } from '../reality/tests.js';
import { Search, attempt } from '../improve/loop.js';

const q = rng(crypto.getRandomValues(new Uint32Array(1))[0]);
const SEEDS = [11, 22, 33, 44]; // same situations every time, so the bars are comparable
let best, search, on = false, tries = 0, kept = 0;
const ready = R.init();
const report = () => postMessage({ type: 'report', model: best, report: average(R, best, SEEDS), tries, kept });
function tick() {
  if (!on) return;
  const r = search.step(); tries = search.tries;
  if (r?.ok) { best = r.model; kept++; report(); } else if (tries % 5 === 0 || r) postMessage({ type: 'tries', tries, kept });
  setTimeout(tick, 0);
}
onmessage = async ({ data }) => {
  await ready;
  if (data.model) { best = data.model; search = new Search(R, best, q); tries = kept = 0; report(); }
  if ('on' in data) { const start = data.on && !on; on = data.on; if (start) tick(); }
  if (data.idea) { const r = attempt(R, best, data.idea, q); if (r.ok) { best = r.model; search = new Search(R, best, q); kept++; } report(); postMessage({ type: 'idea', ok: r.ok, reason: r.reason }); }
};
ready.catch(e => postMessage({ type: 'error', text: String(e) }));
