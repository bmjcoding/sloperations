// Check 2: logs.
import { Incomplete, matcher, norm, sortBy } from './base.mjs';

// ---------- check 2: logs (dynamic event names, secret keys, contract reconciliation) ----------
const words = (k) => k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
function loadContract(tree, cfg) {
  if (!tree.exists(cfg.logs.contract)) throw new Incomplete(`log contract ${cfg.logs.contract} is missing`);
  let c; try { c = JSON.parse(tree.read(cfg.logs.contract)); } catch { throw new Incomplete(`log contract ${cfg.logs.contract} is not valid JSON`); }
  const ok = c && c.events && typeof c.events === 'object' && Object.values(c.events).every((e) => e && ['fields', 'optional', 'spread'].every((k) => e[k] === undefined || (Array.isArray(e[k]) && e[k].every((x) => typeof x === 'string'))));
  if (!ok) throw new Incomplete(`log contract ${cfg.logs.contract} must be {"events": {name: {fields, optional, spread}}}`);
  return c.events;
}
export function checkLogs(tree, cfg, parsed) {
  const out = [], secret = new Set(cfg.logs.secret_words), seen = new Set(), contract = loadContract(tree, cfg), isTest = matcher(cfg.repo.test_roots);
  const push = (f, line, rule, message, fp) => out.push({ rule: `logs/${rule}`, path: f, line, message, fp: norm(fp), severity: 'error' });
  for (const [f, view] of parsed) if (!isTest(f)) for (const call of view.logs) {
    const { line, event } = call;
    for (const k of call.fields) if (words(String(k)).some((w) => secret.has(w)) || secret.has(String(k).toLowerCase().replace(/[^a-z0-9]/g, ''))) push(f, line, 'secret-key', `field "${k}" looks secret-bearing`, `${f}:${k}`);
    if (event.kind !== 'literal') { push(f, line, 'dynamic-event', event.variable ? 'event name is a variable that does not resolve to literals' : 'event name is built at run time; use a literal or a bounded literal set', `${f}:${line}`); continue; }
    for (const ev of event.values) {
      seen.add(ev);
      const spec = Object.hasOwn(contract, ev) ? contract[ev] : null;
      if (!spec) { push(f, line, 'contract', `event "${ev}" is not in ${cfg.logs.contract}`, ev); continue; }
      const listed = new Set([...(spec.fields ?? []), ...(spec.optional ?? []), ...(spec.spread ?? [])]);
      for (const k of call.fields) if (!listed.has(String(k))) push(f, line, 'contract', `event "${ev}" logs field "${k}", which ${cfg.logs.contract} does not list`, `${ev}.${k}`);
      for (const k of spec.fields ?? []) if (!call.fields.map(String).includes(k) && !(call.spread && (spec.spread ?? []).includes(k))) push(f, line, 'contract', `event "${ev}" is missing required field "${k}" here`, `${ev}.${k}`);
    }
  }
  for (const ev of Object.keys(contract).sort(sortBy)) if (!seen.has(ev)) push(cfg.logs.contract, 0, 'contract', `contract event "${ev}" has no producer in the source roots`, ev);
  return out;
}
