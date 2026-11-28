// Entry point: checks the runtime and the pinned parsers, then loads the checker. Missing or mismatched
// tooling is incomplete (exit 3) with the command that fixes it.
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(import.meta.dirname), install = `run: (cd "${here}" && npm ci)`;
const fail = (message) => { process.stderr.write(`slop-check: ${message}\n`); process.exit(3); };
if (Number(process.versions.node.split('.')[0]) < 24) fail(`needs Node >= 24 (this is ${process.versions.node}); install it or set SLOP_CHECK_NODE`);
let lock;
try { lock = JSON.parse(fs.readFileSync(path.join(here, 'package-lock.json'), 'utf8')).packages; } catch { fail(`cannot read ${path.join(here, 'package-lock.json')}`); }
for (const [dir, pin] of Object.entries(lock)) { // every installed package is the pinned version; a platform's optional binaries may be absent
  if (!dir) continue;
  let got;
  try { got = JSON.parse(fs.readFileSync(path.join(here, dir, 'package.json'), 'utf8')).version; } catch { if (pin.optional) continue; fail(`its pinned parsers are not installed; ${install}`); }
  if (got !== pin.version) fail(`its installed parsers do not match package-lock.json; ${install}`);
}
let main;
try { ({ main } = await import('./core.mjs')); } catch (e) { fail(`its parsers do not load (${String(e?.message ?? e).split('\n')[0]}); ${install}`); }
process.exitCode = await main(process.argv.slice(2));
