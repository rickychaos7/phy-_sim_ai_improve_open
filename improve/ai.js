// Bring your own AI. Works with any server that speaks the OpenAI-style chat
// API, including LM Studio and Ollama running on your own machine.
import { LIMITS, LAWS, MAX_COST } from '../engine/model.js';

export function prompt(model, report, failed = []) {
  return `You are improving a physics engine so that it matches reality. Suggest ONE new model.

Current model:
${JSON.stringify(model, null, 1)}

Its results (error 0 = perfect):
${report.results.map(r => `- ${r.name}: error ${(r.error * 100).toFixed(2)}%`).join('\n')}

Settings you may change:
${Object.entries(LIMITS).map(([k, l]) => `- ${k}: ${l.min} to ${l.max}${l.int ? ', whole number' : ''} (${l.about})`).join('\n')}
${Object.entries(LAWS).map(([k, l]) => `- ${k}: a formula for ${l.about}. It may use ${l.vars.join(' and ')}.`).join('\n')}
Formulas may use numbers, + - * / ^, brackets, sqrt(), exp(), log(), min(a,b) and max(a,b), with at most 80 parts each.

Rule: substeps * (4 + solverIterations * innerIterations) must be ${MAX_COST} or less. Lower is faster and scores slightly better.
${failed.length ? `\nAlready tried and rejected:\n${failed.slice(-8).map(f => `- ${JSON.stringify(f.model)} (${f.reason})`).join('\n')}\n` : ''}
Reply with only the complete JSON object for the new model.`;
}

export function readModel(text) {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/g, ''), a = clean.indexOf('{'), b = clean.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('the AI did not return JSON');
  return JSON.parse(clean.slice(a, b + 1));
}

export async function ask(text, env) {
  const base = (env.AI_URL || 'http://localhost:1234/v1').replace(/\/$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST', signal: AbortSignal.timeout(300000),
    headers: { 'content-type': 'application/json', ...(env.AI_KEY && { authorization: `Bearer ${env.AI_KEY}` }) },
    body: JSON.stringify({ model: env.AI_MODEL || 'local-model', messages: [{ role: 'user', content: text }] }),
  });
  if (!res.ok) throw new Error(`the AI server answered ${res.status}`);
  return (await res.json()).choices?.[0]?.message?.content ?? '';
}
