// Feedback from the first runs on real repositories: run 1 (bugs 1 and 2, the passive-pattern calibration) and the field
// proposals (P1 to P7, S4). Each test names the item it encodes.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { append, edit, expectClean, expectFinding, expectIncomplete, FIXTURES, fixture, hasFinding, read, rewriteCatalog, run, SCRIPTS, tempDir, write } from './helpers.mjs';

const docs = (dir) => run(['check', '--only', 'docs'], dir);
const rows = (dir, tool = 'slop-check') => read(dir, `.slop/baseline/${tool}.jsonl`).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const snapshot = (dir) => { const s = tempDir('snap'); fs.cpSync(dir, s, { recursive: true }); return s; };
const inv = (dir) => { const r = run(['inventory'], dir); assert.equal(r.status, 0, r.stdout + r.stderr); return r; };
const row = (res, t, c) => res.records.find((r) => r.table === t && r.column === c);
const STAR = 'its table is read through SELECT * or RETURNING *', WRITE_ONLY = 'written but never read (only INSERT columns or UPDATE SET targets name it)';

test('[run 1, bug 1] "used to" after a contracted or adverbed negation is not history', () => {
  const dir = fixture('ts-repo');
  append(dir, 'AGENTS.md', "\nDrizzle's own migrator isn't used to apply them. The kit's own is therefore not used to hold the width. Tokens aren’t used to sign.\n");
  expectClean(docs(dir));
  append(dir, 'AGENTS.md', '\nThe worker used to poll the queue.\n');
  expectFinding(docs(dir), 'docs/history', { message: 'used to' });
});

test('[run 1, calibration, D4] the passive "was removed" is not flagged at all', () => {
  const dir = fixture('ts-repo');
  append(dir, 'AGENTS.md', '\nThe page says whether they were removed before. The queue table was renamed when the worker split.\n');
  expectClean(docs(dir));
  const warned = run(['check', '--only', 'docs', '--warnings'], dir);
  assert.ok(!/were removed|was renamed/.test(warned.stdout), warned.stdout);
});

test('[P4] a "Release notes" heading over feature prose is clean; one over dated or versioned entries is history', () => {
  const dir = fixture('ts-repo');
  append(dir, 'README.md', '\n## Release notes\n\nThe release notes view lists what shipped in each deploy.\n');
  expectClean(docs(dir));
  append(dir, 'AGENTS.md', '\n## Changes\n\n- 2026-11-27: the queue drains on shutdown.\n');
  expectFinding(docs(dir), 'docs/history', { path: 'AGENTS.md', message: 'heading' });
  const versioned = fixture('ts-repo');
  append(versioned, 'README.md', '\n## [1.2.0] - 2026-01-05\n\nAdds the queue.\n');
  expectFinding(docs(versioned), 'docs/history', { path: 'README.md', message: 'heading' });
});

test('[P3] a backticked token is a path only when its first segment exists here', () => {
  const dir = fixture('ts-repo');
  append(dir, 'AGENTS.md', '\nBranches start with `bugfix/` or `chore/`. Name drafts `pr120-1.md`; the release PR adds `release.md`; the kit ships `cmb.css` and `kit/styles/components.css`.\n');
  expectClean(docs(dir));
  append(dir, 'AGENTS.md', '\nSee `server/no-such-module.ts` and `./CONTRIBUTING.md`.\n');
  const res = docs(dir);
  expectFinding(res, 'docs/refs', { message: 'server/no-such-module.ts' });
  expectFinding(res, 'docs/refs', { message: 'CONTRIBUTING.md' });
  assert.ok(!hasFinding(res, 'docs/refs', { message: 'bugfix' }) && !hasFinding(res, 'docs/refs', { message: 'cmb.css' }), res.stdout);
});

test('[P5, audit 3 astra H4] fixture trees under a test root are test input; a fixtures folder in production code is scanned', () => {
  const dir = fixture('ts-repo');
  write(dir, 'test/fixtures/sample/CHANGELOG.md', '# Changelog\n\n## 1.0.0\n\nThe parser used to crash.\n');
  write(dir, 'test/fixtures/sample/planted.ts', '// eslint-disable-next-line no-console\nconsole.log(1);\n');
  edit(dir, 'cleanup.toml', 'roots = ["README.md", "AGENTS.md", "docs", "vendor/README.md"]', 'roots = ["README.md", "AGENTS.md", "docs", "vendor/README.md", "test/fixtures"]');
  const res = run(['check'], dir);
  expectClean(res);
  assert.match(res.stderr, /fixture trees are test input and not scanned \(\[repo\] fixtures\): test\/fixtures/);
  write(dir, 'server/fixtures/planted.ts', '// eslint-disable-next-line no-console\nconsole.log(1);\n');
  expectFinding(run(['check'], dir), 'comments/unexplained-suppression', { path: 'server/fixtures/planted.ts' });
  edit(dir, 'cleanup.toml', 'build_outputs = ["dist/**"]', 'build_outputs = ["dist/**"]\nfixtures = []');
  const scanned = run(['check'], dir);
  expectFinding(scanned, 'comments/unexplained-suppression', { path: 'test/fixtures/sample/planted.ts' });
  expectFinding(scanned, 'docs/history', { path: 'test/fixtures/sample/CHANGELOG.md' });
});

test('[run 1, bug 2] the SELECT * note goes only to the table the star reads, not a subquery table', () => {
  const dir = fixture('ts-repo');
  write(dir, 'server/due.ts', 'export const overdue = "select * from incidents where id in (select incident_id from status_updates where next_due_at < now())";\n');
  const res = inv(dir);
  assert.ok(row(res, 'incidents', 'title').notes.includes(STAR), res.stdout);
  assert.ok(!row(res, 'status_updates', 'body').notes.includes(STAR), res.stdout);
});

test('[run 1] an UPDATE SET target that nothing reads is noted as written but never read', () => {
  const dir = fixture('ts-repo');
  rewriteCatalog(dir, (c) => c.columns.push({ schema: 'public', table: 'status_updates', column: 'ready_at', nullable: true, type: 'timestamp with time zone', default: null }));
  write(dir, 'server/ready.ts', 'export const markReady = `update status_updates set ready_at = now(), body = body || $1 where id = $2`;\n');
  const res = inv(dir);
  assert.equal(row(res, 'status_updates', 'ready_at').status, 'referenced');
  assert.ok(row(res, 'status_updates', 'ready_at').notes.includes(WRITE_ONLY), res.stdout);
  assert.ok(!row(res, 'status_updates', 'body').notes.includes(WRITE_ONLY), res.stdout); // "body || $1" reads it
});

test('[P2, D2] an edited baselined line pairs as a move at check time; the baseline never changes for it', () => {
  const dir = fixture('ts-repo');
  assert.equal(run(['baseline', '--write'], dir).status, 0); // rows now carry their messages
  const base = snapshot(dir), before = read(dir, '.slop/baseline/slop-check.jsonl');
  edit(dir, 'server/telemetry.ts', '  console.log(JSON.stringify(record));', '  console.log(JSON.stringify(record, null, 0));');
  const moved = run(['check'], dir);
  expectClean(moved);
  expectFinding(moved, 'comments/suppression', { status: 'moved' });
  assert.equal(run(['check', '--shrink'], dir).status, 0);
  assert.equal(read(dir, '.slop/baseline/slop-check.jsonl'), before); // a shrink never re-keys
  assert.equal(run(['policy', '--base-policy-dir', base], dir).status, 0);
  const edited = read(dir, '.slop/baseline/slop-check.jsonl').replace(/"message":"inline suppression: [^"]*"/, '"message":"inline suppression: anything"');
  write(dir, '.slop/baseline/slop-check.jsonl', edited);
  expectFinding(run(['policy', '--base-policy-dir', base], dir), 'policy/weakening', { message: 'changes the message' });
});

test('[D2, audit 3 astra H1] a suppression that moves to another function, or is reworded, is new plus stale', () => {
  const dir = fixture('ts-repo');
  assert.equal(run(['baseline', '--write'], dir).status, 0);
  const line = '  // eslint-disable-next-line no-console -- the logger is the one module that writes stdout\n  console.log(JSON.stringify(record));\n';
  edit(dir, 'server/telemetry.ts', line, '  void record;\n');
  append(dir, 'server/telemetry.ts', `export function other(record: unknown): void {\n${line}}\n`);
  const res = run(['check'], dir);
  expectFinding(res, 'comments/suppression', { status: 'new' });
  expectFinding(res, 'comments/suppression', { status: 'stale' });
  const top = fixture('ts-repo'); // no named symbol (module level): never paired, whatever the message
  write(top, 'shared/banner.ts', '// eslint-disable-next-line no-console -- the startup banner\nconsole.log("ready");\nexport {};\n');
  assert.equal(run(['baseline', '--write'], top).status, 0);
  edit(top, 'shared/banner.ts', 'console.log("ready");', 'console.log(process.env);');
  const moduleLevel = run(['check'], top);
  expectFinding(moduleLevel, 'comments/suppression', { status: 'new' });
  expectFinding(moduleLevel, 'comments/suppression', { status: 'stale' });
  const swap = fixture('ts-repo');
  assert.equal(run(['baseline', '--write'], swap).status, 0);
  edit(swap, 'server/telemetry.ts', 'no-console -- the logger is the one module that writes stdout', 'no-console -- stdout is the log sink');
  const reworded = run(['check'], swap);
  expectFinding(reworded, 'comments/suppression', { status: 'new' });
  expectFinding(reworded, 'comments/suppression', { status: 'stale' });
});

test('[P1] check --shrink lowers stale rows in the same run, writes nothing else, and needs no approval', () => {
  const dir = fixture('ts-repo'), base = snapshot(dir), before = read(dir, '.slop/baseline/slop-check.jsonl');
  edit(dir, 'server/telemetry.ts', '  // eslint-disable-next-line no-console -- the logger is the one module that writes stdout\n', '');
  const stale = run(['check'], dir);
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /only stale baseline rows fail; run check with --shrink/);
  const shrunk = run(['check', '--shrink'], dir);
  assert.equal(shrunk.status, 0, shrunk.stdout + shrunk.stderr);
  expectFinding(shrunk, 'comments/suppression', { status: 'shrunk' });
  assert.equal(read(dir, '.slop/baseline/slop-check.jsonl'), before.split('\n').filter((l) => l && !l.includes('comments/suppression')).join('\n') + '\n');
  expectClean(run(['check'], dir));
  assert.equal(run(['policy', '--base-policy-dir', base], dir).status, 0);
  assert.equal(run(['check', '--shrink', '--only', 'docs'], dir).status, 2);
});

test('[P1] --shrink never adds a row for a new finding', () => {
  const dir = fixture('ts-repo'), before = read(dir, '.slop/baseline/slop-check.jsonl');
  append(dir, 'AGENTS.md', '\nThe worker used to poll the queue.\n');
  assert.equal(run(['check', '--shrink'], dir).status, 1);
  assert.equal(read(dir, '.slop/baseline/slop-check.jsonl'), before);
});

test('[P6] with no database, the other checks still run and report; the run is incomplete, never a pass', () => {
  const dir = fixture('ts-repo'), before = read(dir, '.slop/baseline/slop-check.jsonl');
  append(dir, 'AGENTS.md', '\nThe worker used to poll the queue.\n');
  const res = run(['check'], dir, { catalog: false });
  expectIncomplete(res, 'schema: no --catalog-command');
  expectFinding(res, 'docs/history', { status: 'new' });
  assert.ok(!hasFinding(res, 'comments/suppression', { status: 'stale' }), res.stdout);
  assert.equal(run(['baseline', '--write'], dir, { catalog: false }).status, 3);
  assert.equal(read(dir, '.slop/baseline/slop-check.jsonl'), before);
});

test('[P7, audit 3 astra M3/H5] pyright: a missing import is a finding that is never baselined; a run that analyzed nothing is incomplete', () => {
  const dir = fixture('py-repo'), reports = path.join(FIXTURES, 'reports');
  fs.copyFileSync(path.join(reports, 'mod.py.txt'), path.join(dir, 'app/mod.py'));
  const diag = (module, line) => ({ file: `${fs.realpathSync(dir)}/app/mod.py`, severity: 'error', message: `Import "${module}" could not be resolved`, range: { start: { line, character: 0 }, end: { line, character: 1 } }, rule: 'reportMissingImports' });
  const put = (json) => { write(dir, '.slop/reports/pyright.json', JSON.stringify(json)); write(dir, '.slop/reports/pyright.json.exit', `${json.generalDiagnostics.length ? 1 : 0}\n`); };
  put({ generalDiagnostics: [diag('boto3', 0)], summary: { filesAnalyzed: 2 } });
  append(dir, 'cleanup.toml', '\n[baseline.reports]\npyright = ".slop/reports/pyright.json"\n');
  expectFinding(run(['check'], dir), 'reportMissingImports', { message: 'boto3' });
  assert.equal(run(['baseline', '--write'], dir).status, 0);
  const after = run(['check'], dir); // still blocking after a baseline write
  assert.equal(after.status, 1);
  expectFinding(after, 'reportMissingImports', { message: 'boto3' });
  put({ generalDiagnostics: [], summary: { filesAnalyzed: 0 } });
  expectIncomplete(run(['check'], dir), 'pyright analyzed 0 files');
});

test('[S4] the checker refuses an install that does not match its lockfile (incomplete, exit 3)', () => {
  const dir = tempDir('launcher');
  for (const f of ['slop-check', 'package.json', 'package-lock.json']) fs.copyFileSync(path.join(SCRIPTS, f), path.join(dir, f));
  fs.chmodSync(path.join(dir, 'slop-check'), 0o755);
  fs.cpSync(path.join(SCRIPTS, 'slop_check'), path.join(dir, 'slop_check'), { recursive: true });
  fs.symlinkSync(path.join(SCRIPTS, 'node_modules'), path.join(dir, 'node_modules'));
  const launch = () => spawnSync(path.join(dir, 'slop-check'), ['check', '--help'], { encoding: 'utf8' });
  assert.equal(launch().status, 0, launch().stderr);
  const lock = JSON.parse(fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8'));
  lock.packages['node_modules/oxc-parser'].version = '0.0.1'; // a lockfile bumped after the install
  fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify(lock));
  const r = launch();
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stderr, /do not match package-lock\.json; run: \(cd ".*" && npm ci\)/);
});
