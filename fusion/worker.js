import { chance, invent, polish, judge } from './design.js';
import { rng } from '../reality/tests.js';
const q = rng(crypto.getRandomValues(new Uint32Array(1))[0]); let best, goal, on = false, tries = 0;
function hunt() {
  if (!on) return;
  const g = goal, fresh = q() < 0.2 && invent(g, q, { steps: 200, rounds: 5 }), found = polish(fresh?.design ?? best, g, q, { tries: 60 }); tries++;
  if (on && g === goal && found) { const r = judge(best, found.design, g, q, 500); if (r.ok) { best = found.design; postMessage({ type: 'better', design: best, goal: g, chance: r.chance }); } }
  postMessage({ type: 'tries', tries }); setTimeout(hunt, 0);
}
onmessage = ({ data: d }) => {
  if (d.type === 'chance') postMessage({ type: 'chance', id: d.id, chance: chance(d.design, d.goal, rng(7), 250) });
  if (d.type === 'hunt') { const start = !on; on = d.on; best = d.best; goal = d.goal; if (on) { tries = 0; if (start) hunt(); } }
};
