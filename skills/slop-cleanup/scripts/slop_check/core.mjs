// slop-check: the slop-cleanup skill's deterministic checks (Node 24+; parsers pinned in ../package.json).
// Reads one frozen tree and never runs git. Symbolic links are never followed. Exit codes: 0 pass,
// 1 blocking findings, 2 usage or config error, 3 incomplete (a root, input, report or comparison is
// missing or unusable, a partial run, or an internal error). This module: collection and the CLI.
import fs from 'node:fs';
import path from 'node:path';
import { CHECKS, Incomplete, Usage, clip, group, loadConfig, makeTree, sortBy } from './base.mjs';
import { baselinable, baselineFiles, checkReaders, compareBaseline, comparePolicy, readReport, rowLine, rowsFor, shrinkBaseline } from './baseline.mjs';
import { inventory } from './inventory.mjs';
import { checkLogs } from './logs.mjs';
import { catalogQuery, checkSchema } from './schema.mjs';
import { parseSources } from './sources.mjs';
import { checkComments, checkDocs } from './text.mjs';
import { checkFiles } from './files.mjs';

// ---------- CLI ----------
const HELP = `usage: slop-check <command> --root DIR [options]
  check [--only docs,comments,logs,schema,files] [--warnings] [--catalog-command CMD] [--shrink]
                                                       the deterministic checks through the baseline;
                                                       --shrink also drops stale rows and re-keys moved ones
  baseline --write [--catalog-command CMD]             rewrite baseline files from a full run (keeps reasons)
  policy --base-policy-dir DIR                          compare policy paths with a protected snapshot
  inventory [--catalog-command CMD]                    advisory column inventory (never blocking)
  catalog-query                                        print the PostgreSQL catalog query for this tree`;
const OPTIONS = { check: ['only', 'warnings', 'catalog-command', 'shrink'], baseline: ['write', 'catalog-command'], policy: ['base-policy-dir'], inventory: ['catalog-command'], 'catalog-query': [] };
const FLAGS = new Set(['warnings', 'write', 'shrink', 'help']);
function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const k = a.slice(2);
    if (FLAGS.has(k)) o[k] = true;
    else if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) throw new Usage(`--${k} needs a value`);
    else o[k] = argv[++i];
  }
  return o;
}
const fmt = (f) => JSON.stringify(Object.fromEntries(['status', 'severity', 'tool', 'rule', 'path', 'line', 'message'].filter((k) => f[k] !== undefined).map((k) => [k, f[k]])));
function emit(records) { const lines = records.map(fmt).sort(sortBy); if (lines.length) process.stdout.write(lines.join('\n') + '\n'); }
// Each check and each tool report stands alone: an incomplete one becomes a gap, and the others still run and report.
// Docs run first; when the source views cannot be built, only the checks and reports that read them become gaps.
async function collect(tree, cfg, checks, withReports, command) {
  const want = (c) => checks.includes(c), out = [], notes = [], gaps = [];
  const guard = async (name, fn, tool) => { try { await fn(); } catch (e) { if (!(e instanceof Incomplete)) throw e; gaps.push({ name, tool, message: e.message }); } };
  if (want('docs')) await guard('docs', () => out.push(...checkDocs(tree, cfg)));
  if (want('files')) out.push(...checkFiles(tree, cfg));
  let parsed = new Map();
  if (want('comments') || want('logs') || withReports) await guard('sources', () => { parsed = parseSources(tree, cfg); });
  const views = !gaps.some((g) => g.name === 'sources'), unviewed = (name, tool) => gaps.push({ name, tool, message: 'needs the source views, which could not be built (see sources)' });
  if (want('comments')) views ? out.push(...checkComments(tree, cfg, parsed)) : unviewed('comments');
  if (want('logs')) views ? await guard('logs', () => out.push(...checkLogs(tree, cfg, parsed))) : unviewed('logs');
  if (want('schema')) await guard('schema', async () => { const s = await checkSchema(tree, cfg, command); out.push(...s.findings); notes.push(...s.notes); });
  const own = out.map((f) => ({ tool: 'slop-check', ...f }));
  if (withReports) for (const [tool, spec] of Object.entries(cfg.baseline.reports)) views ? await guard(tool, () => own.push(...readReport(tree, tool, spec, parsed)), tool) : unviewed(tool, tool);
  return { findings: own, notes, gaps };
}
const incomplete = (message, rule = 'incomplete') => ({ status: 'incomplete', severity: 'error', tool: 'slop-check', rule, path: '.', line: 0, message });
export async function main(argv) {
  try {
    const o = parseArgs(argv), cmd = o._[0];
    if (!cmd || o.help) { console.log(HELP); return cmd ? 0 : 2; }
    if (!OPTIONS[cmd] || o._.length > 1) throw new Usage(`unknown command or argument: ${o._.join(' ')}\n${HELP}`);
    for (const k of Object.keys(o)) if (k !== '_' && k !== 'root' && !OPTIONS[cmd].includes(k)) throw new Usage(`${cmd} does not take --${k}`);
    const root = path.resolve(o.root ?? '.'), cfg = loadConfig(root);
    checkReaders(cfg);
    const only = typeof o.only === 'string' ? o.only.split(',').map((s) => s.trim()) : null;
    for (const c of only ?? []) if (!CHECKS.includes(c)) throw new Usage(`unknown check "${c}" in --only (known: ${CHECKS.join(', ')})`);
    const checks = only ?? cfg.checks.required, tree = makeTree(root, cfg, cmd === 'check' || cmd === 'baseline' ? checks : cmd === 'inventory' ? ['comments'] : []); // inventory reads the same sources as comments
    if (cmd === 'catalog-query') { console.log(catalogQuery(tree, cfg)); return 0; }
    if (cmd === 'policy') { const r = comparePolicy(tree, o['base-policy-dir'] && path.resolve(o['base-policy-dir']), cfg); emit(r); return r.some((f) => f.severity === 'error') ? 1 : 0; }
    if (cmd === 'inventory') { const inv = await inventory(tree, cfg, o['catalog-command']); for (const l of [...inv.rows.map((r) => JSON.stringify(r)), ...inv.unresolved.map((u) => JSON.stringify({ unresolved: u }))]) console.log(l); return 0; }
    if (o.shrink && only) throw new Usage('--shrink needs a full run; drop --only');
    if (tree.fixtureDirs.length) process.stderr.write(`slop-check: fixture trees are test input and not scanned ([repo] fixtures): ${tree.fixtureDirs.join(', ')}\n`);
    const { findings, notes, gaps } = await collect(tree, cfg, checks, !only, o['catalog-command']);
    const errors = findings.filter(baselinable), byTool = group(errors, (f) => f.tool), dir = path.join(root, cfg.baseline.dir);
    if (cmd === 'baseline') {
      if (!o.write) throw new Usage('baseline needs --write');
      if (gaps.length) throw new Incomplete(`baseline --write needs a complete run: ${gaps.map((g) => g.message).join('; ')}`);
      const files = baselineFiles(tree, cfg, root), tool = (f) => path.posix.basename(f, '.jsonl'); // validated before anything is written
      const tools = new Set(['slop-check', ...byTool.keys(), ...[...files.keys()].map(tool)]), old = new Map([...files].map(([f, rows]) => [tool(f), rows]));
      fs.mkdirSync(dir, { recursive: true });
      for (const t of [...tools].sort(sortBy)) { const rows = rowsFor(byTool.get(t) ?? [], old.get(t) ?? []); fs.writeFileSync(path.join(dir, `${t}.jsonl`), rows.map(rowLine).join('\n') + (rows.length ? '\n' : '')); }
      return 0;
    }
    const files = baselineFiles(tree, cfg, root), rows = [...files.values()].flat(), sentinel = path.posix.join(path.posix.normalize(cfg.baseline.dir), 'slop-check.jsonl');
    if (!files.has(sentinel)) gaps.push({ name: 'baseline', message: `no ${sentinel}: run baseline --write once and commit the baseline folder` });
    const ran = (r) => !gaps.some((g) => g.tool === r.tool || (r.tool === 'slop-check' && r.rule.startsWith(`${g.name}/`))); // a gap's rows are not judged
    const cmp = compareBaseline(errors, rows.filter((r) => ran(r) && (!only || (r.tool === 'slop-check' && only.some((c) => r.rule.startsWith(`${c}/`))))));
    if (o.shrink && gaps.length) notes.push('--shrink wrote nothing: an incomplete run cannot prove a row stale');
    else if (o.shrink) shrinkBaseline(root, files, cmp);
    const judged = o.shrink && !gaps.length ? cmp.records.map((f) => (f.status === 'stale' ? { ...f, status: 'shrunk', severity: 'warning', message: f.message.replace(/: shrink the baseline/, '; row lowered') } : f)) : cmp.records;
    const result = [...judged, ...findings.filter((f) => !baselinable(f) && (f.severity === 'error' || o.warnings))];
    const failed = result.filter((f) => f.severity === 'error').length, skipped = [...cfg.checks.required.filter((c) => !checks.includes(c)), ...(only && Object.keys(cfg.baseline.reports).length ? ['tool reports'] : [])];
    if (only && skipped.length) result.push(incomplete(`partial run: --only skips ${skipped.join(', ')}; a partial run is never a pass`, 'partial-run'));
    for (const g of gaps) result.push(incomplete(clip(`${g.name}: ${g.message}`)));
    emit(result);
    for (const n of notes) process.stderr.write(`slop-check: ${n}\n`);
    for (const g of gaps) process.stderr.write(`slop-check: incomplete: ${g.name}: ${g.message}\n`);
    const partial = result.some((f) => f.rule === 'partial-run');
    if (failed && result.every((f) => f.severity !== 'error' || f.status === 'stale')) process.stderr.write('slop-check: only stale baseline rows fail; run check with --shrink to lower them (a shrink needs no approval)\n');
    const summary = failed ? `${failed} blocking finding(s)` : gaps.length ? `incomplete: ${gaps.map((g) => g.name).join(', ')}` : partial ? 'partial run, no findings' : 'pass';
    process.stderr.write(`slop-check: ${summary}${failed && gaps.length ? `; incomplete: ${gaps.map((g) => g.name).join(', ')}` : ''}\n`);
    return gaps.length ? 3 : failed ? 1 : partial ? 3 : 0; // an incomplete run is never read as an ordinary failure or a pass
  } catch (e) {
    if (e instanceof Usage) { process.stderr.write(`slop-check: ${e.message}\n`); return 2; }
    const message = e instanceof Incomplete ? e.message : `internal error: ${e?.stack ?? e}`;
    emit([incomplete(clip(message))]); process.stderr.write(`slop-check: incomplete: ${message}\n`); return 3;
  }
}
