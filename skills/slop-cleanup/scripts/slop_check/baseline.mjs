// Check 4: the finding-fingerprinted baseline, tool reports, and the policy comparison.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Incomplete, Usage, clip, group, indexTree, loadConfig, norm, sortBy, under } from './base.mjs';
import { PYTHON } from './sources.mjs';

// ---------- check 4: finding-fingerprinted baseline, tool reports, and the policy comparison ----------
// Rules that always fail (format:rule), and tools whose findings are never baselined (a leaked secret is fixed, never allowed).
const NEVER_BASELINED = new Set(['knip:unlisted', 'knip:unresolved', 'deptry:DEP001', 'pyright:reportMissingImports']), NEVER_TOOLS = new Set(['gitleaks']);
const never = (f) => NEVER_BASELINED.has(`${f.format ?? f.tool}:${f.rule}`) || NEVER_TOOLS.has(f.tool);
const rowKey = (r) => JSON.stringify([r.tool, r.rule, r.path, r.fingerprint]);
const ROW_KEYS = ['tool', 'rule', 'path', 'fingerprint', 'message', 'count', 'reason'];
export const rowLine = (r) => JSON.stringify(Object.fromEntries(ROW_KEYS.filter((k) => r[k] !== undefined).map((k) => [k, r[k]])));
function readRows(file) {
  if (!fs.existsSync(file)) return [];
  const rows = [], seen = new Set();
  fs.readFileSync(file, 'utf8').split('\n').forEach((l, i) => {
    if (!l.trim()) return;
    let r; try { r = JSON.parse(l); } catch { throw new Incomplete(`${file}:${i + 1}: baseline row is not JSON`); }
    const valid = r && typeof r === 'object' && Object.keys(r).every((k) => ROW_KEYS.includes(k)) && ['tool', 'rule', 'path', 'fingerprint'].every((k) => typeof r[k] === 'string' && r[k])
      && Number.isInteger(r.count) && r.count >= 1 && ['reason', 'message'].every((k) => r[k] === undefined || typeof r[k] === 'string');
    if (!valid) throw new Incomplete(`${file}:${i + 1}: baseline row needs tool, rule, path, fingerprint and a positive integer count`);
    if (seen.has(rowKey(r))) throw new Incomplete(`${file}:${i + 1}: duplicate baseline row`);
    if (never(r)) throw new Incomplete(`${file}:${i + 1}: ${r.tool} ${r.rule} always fails and cannot be baselined`);
    seen.add(rowKey(r)); rows.push(r);
  });
  return rows;
}
// The baseline files: the *.jsonl files directly in [baseline] dir, from the tree index (regular, in the tree, case-exact),
// each holding only rows of the tool it is named for. A nested or misnamed file is incomplete.
export function baselineFiles(index, cfg, root) {
  const dir = path.posix.normalize(cfg.baseline.dir).replace(/\/+$/, ''), files = index.files.filter((f) => f.endsWith('.jsonl') && under(f, [dir])).sort(sortBy);
  const nested = files.filter((f) => path.posix.dirname(f) !== dir);
  if (nested.length) throw new Incomplete(`baseline files must sit directly in ${dir}: ${nested.join(', ')}`);
  return new Map(files.map((f) => {
    const rows = readRows(path.join(root, f)), tool = path.posix.basename(f, '.jsonl'), other = rows.find((r) => r.tool !== tool);
    if (other) throw new Incomplete(`${f} holds a ${other.tool} row; each baseline file holds only its own tool's rows`);
    return [f, rows];
  }));
}
export function checkReaders(cfg) {
  for (const [name, spec] of Object.entries(cfg.baseline.reports)) if (!CONVERT[spec.format]) throw new Usage(`cleanup.toml: no reader for format "${spec.format}" of report "${name}" (known: ${Object.keys(CONVERT).join(', ')})`);
}
const CONVERT = {
  ruff: (j) => j.map((d) => ({ rule: d.code ?? 'syntax-error', path: d.filename, line: d.location?.row, message: d.message })),
  oxlint: (j) => j.diagnostics.filter((d) => d.severity === 'error').map((d) => ({ rule: d.code ?? (/^Unused .*directive/.test(d.message) ? 'unused-disable-directive' : 'oxlint'), path: d.filename, line: d.labels?.[0]?.span?.line, message: d.message })),
  pyright: (j) => { // a run that analyzed nothing is not evidence
    if (j.summary?.filesAnalyzed === 0) throw new Incomplete('pyright analyzed 0 files: check its include paths and the environment it reads');
    return j.generalDiagnostics.filter((d) => d.severity === 'error').map((d) => ({ rule: d.rule ?? d.severity, path: d.file, line: d.range.start.line + 1, message: d.message }));
  },
  shellcheck: (j) => j.comments.filter((c) => ['error', 'warning'].includes(c.level)).map((c) => ({ rule: `SC${c.code}`, path: c.file, line: c.line, message: c.message })), // -f json1 -S warning
  sarif: (j) => j.runs.flatMap((run) => (run.results ?? []).filter((r) => ['error', 'warning'].includes(r.level ?? 'warning')).map((r) => {
    const loc = r.locations?.[0]?.physicalLocation, uri = loc?.artifactLocation?.uri ?? '.';
    return { rule: r.ruleId ?? 'sarif', path: decodeURIComponent(uri.replace(/^file:\/\//, '')), line: loc?.region?.startLine, message: r.message?.text ?? r.ruleId };
  })),
  knip: (j) => [...j.issues.flatMap((i) => Object.entries(i).filter(([, v]) => Array.isArray(v)).flatMap(([rule, v]) => v.flat().filter((x) => x?.name).map((x) => ({ rule, path: i.file, line: x.line, fp: x.name, message: `${rule}: ${x.name}` }))))],
  deptry: (j) => j.map((d) => ({ rule: d.error.code, path: d.location.file, line: d.location.line, fp: d.module, message: d.error.message })),
  pydoclint: (text) => { // file lines, then indented "N: DOCnnn: message" lines; anything else means it did not run cleanly
    let cur = null;
    return text.split('\n').filter((l) => l.trim()).map((l) => {
      const m = l.match(/^\s+(\d+): (DOC\d+): (.*)$/);
      if (m && cur) return { rule: m[2], path: cur, line: +m[1], message: m[3] };
      if (/^\S+$/.test(l) && /\.pyi?$/.test(l)) { cur = l; return null; }
      throw new Error(`unrecognized line "${clip(l)}"`);
    }).filter(Boolean);
  },
};
export function readReport(tree, tool, spec, views) { // tool: the report's name, which its baseline rows carry
  const exitFile = `${spec.file}.exit`;
  if (!tree.exists(spec.file) || !tree.exists(exitFile)) throw new Incomplete(`report for ${tool} is missing: write ${spec.file} and its exit status to ${exitFile} on every run`);
  const code = tree.read(exitFile).trim();
  if (code !== '0' && code !== '1') throw new Incomplete(`${tool} did not complete (exit ${code || 'unknown'}); its report is not evidence`);
  let items;
  try { const text = tree.read(spec.file); items = CONVERT[spec.format](spec.format === 'pydoclint' ? text : JSON.parse(text)); } catch (e) { if (e instanceof Incomplete) throw e; throw new Incomplete(`${tool} report ${spec.file} is unreadable: ${clip(e.message)}`); }
  if ((code === '0') !== (items.length === 0)) throw new Incomplete(`${tool} exited ${code} but its report has ${items.length} error finding(s); regenerate it`);
  const real = fs.realpathSync(tree.root);
  return items.map((it) => {
    const raw = String(it.path ?? '.'), abs = path.isAbsolute(raw) ? raw : path.join(real, spec.cwd, raw);
    const p = path.relative(real, fs.existsSync(abs) ? fs.realpathSync(abs) : abs).split(path.sep).join('/');
    if (p.startsWith('..') || path.isAbsolute(p)) throw new Incomplete(`${tool} reports a path outside the tree: ${raw}`);
    if (p !== '.' && !tree.exists(p) && !tree.skip(p)) throw new Incomplete(`${tool} reports a finding in ${p}, which is not in the tree; regenerate its report`);
    const lines = it.line && tree.exists(p) ? tree.read(p).split('\n') : null;
    if (lines && it.line > lines.length) throw new Incomplete(`${tool} reports ${p}:${it.line}, past the end of the file; regenerate its report`);
    const src = lines ? lines[it.line - 1] : null, sym = views.get(p)?.symbolAt(it.line ?? 0) ?? '';
    return { tool, format: spec.format, rule: String(it.rule), path: p, line: it.line ?? 0, message: it.message ?? it.rule, fp: norm(it.fp ?? (src != null ? `${sym} :: ${src}` : it.message)), severity: 'error' };
  });
}
// The symbol a fingerprint binds to ("symbol :: source line"); empty when it names none (module level, or no symbol at all).
const symbolOf = (fp) => { const i = fp.indexOf(':: '); return i < 0 ? '' : fp.slice(0, i).trim(); };
const moveKey = (r) => (!symbolOf(r.fingerprint) || !r.message ? null : JSON.stringify([r.tool, r.rule, r.path, symbolOf(r.fingerprint), r.message]));
// New findings beyond the baseline, stale rows, and moves. A finding whose baselined line was edited comes back under a new
// fingerprint and pairs, at check time only, one for one with a stale row of the same tool, rule, path, named symbol and
// message: it is reported "moved" and does not block. The baseline file never changes for a move.
export function compareBaseline(findings, rows) {
  const cur = group(findings, (f) => rowKey({ ...f, fingerprint: f.fp })), base = new Map(rows.map((r) => [rowKey(r), r])), news = [], stale = [];
  for (const [k, list] of cur) news.push(...list.slice(never(list[0]) ? 0 : (base.get(k)?.count ?? 0)));
  for (const [k, r] of base) { const n = cur.get(k)?.length ?? 0; if (n < r.count) stale.push({ row: r, found: n, left: r.count - n }); }
  const out = [];
  for (const f of news) {
    const mk = never(f) ? null : moveKey({ ...f, fingerprint: f.fp, message: clip(f.message) }), s = mk && stale.find((x) => x.left > 0 && moveKey(x.row) === mk);
    if (s) { s.left--; out.push({ ...f, status: 'moved', severity: 'warning', message: `${f.message} (a baselined finding whose line changed)` }); }
    else out.push({ ...f, status: 'new' });
  }
  for (const { row: r, left } of stale) if (left) out.push({ tool: r.tool, rule: r.rule, path: r.path, line: 0, severity: 'error', status: 'stale', fp: r.fingerprint, message: `baseline expects ${r.count}, found ${r.count - left}: shrink the baseline (${clip(r.fingerprint)})` });
  return { records: out, stale };
}
// --shrink: lower each stale row by what this run did not find (a moved finding still counts), and write nothing else.
export function shrinkBaseline(root, files, cmp) {
  const low = new Map(cmp.stale.filter((s) => s.left).map((s) => [rowKey(s.row), s.row.count - s.left]));
  for (const [f, rows] of files) {
    if (!rows.some((r) => low.has(rowKey(r)))) continue;
    const out = rows.map((r) => ({ ...r, count: low.get(rowKey(r)) ?? r.count })).filter((r) => r.count > 0);
    fs.writeFileSync(path.join(root, f), out.map(rowLine).join('\n') + (out.length ? '\n' : ''));
  }
}
export const baselinable = (f) => f.severity === 'error' && !never(f) && (f.tool !== 'slop-check' || /^(?:docs|comments|files)\//.test(f.rule));
export function rowsFor(findings, old) {
  const counts = new Map(), reasons = new Map(old.map((r) => [rowKey(r), r.reason]));
  for (const f of findings) { const r = { tool: f.tool, rule: f.rule, path: f.path, fingerprint: f.fp, message: clip(f.message) }, k = rowKey(r); counts.set(k, { ...r, count: (counts.get(k)?.count ?? 0) + 1, reason: reasons.get(k) }); }
  return [...counts.values()].sort((a, b) => sortBy(rowKey(a), rowKey(b)));
}
const LINT_TOOLS = ['ruff', 'pyright', 'pydoclint', 'deptry', 'mypy'], LINT_TABLE = new RegExp(String.raw`^\s*\[\[?tool\.(?:${LINT_TOOLS.join('|')})\b`, 'm');
// A pyproject.toml's lint tables, parsed by Python's tomllib (dependencies are not policy).
function lintTables(file) {
  const code = `import json, sys, tomllib\nt = tomllib.loads(sys.stdin.read()).get("tool", {})\nprint(json.dumps({k: t[k] for k in ${JSON.stringify(LINT_TOOLS)} if k in t}, sort_keys=True))`;
  const r = spawnSync(PYTHON(), ['-I', '-S', '-B', '-c', code], { input: fs.readFileSync(file, 'utf8'), encoding: 'utf8' });
  if (r.status !== 0) throw new Incomplete(`policy: cannot read the lint tables of ${file} (${PYTHON()}): ${clip(r.stderr || r.error?.message)}`);
  return r.stdout;
}
// Configuration the linters discover on their own; every such file must be a declared policy path.
const TOOL_CONFIG = /^(?:\.?oxlintrc\.jsonc?|eslint\.config\.[cm]?[jt]s|\.eslintrc(?:\.\w+)?|tsconfig(?:\.[\w-]+)?\.json|jsconfig\.json|\.?knip\.jsonc?|knip(?:\.config)?\.[cm]?[jt]s|\.?ruff\.toml|pyrightconfig\.json|setup\.cfg|tox\.ini|\.flake8|\.?mypy\.ini|biome\.jsonc?|\.hadolint\.ya?ml|\.shellcheckrc|\.?gitleaks\.toml|\.gitleaksignore|pnpm-workspace\.yaml|\.npmrc|bunfig\.toml|uv\.toml)$/;
export function comparePolicy(tree, baseDir, cfg) {
  if (!baseDir || !fs.existsSync(baseDir) || !fs.statSync(baseDir).isDirectory()) throw new Incomplete('policy: no protected policy snapshot (--base-policy-dir); comparison is incomplete');
  const baseCfg = loadConfig(baseDir), base = indexTree(baseDir), out = [];
  for (const p of baseCfg.policy.paths) if (!base.exists(p)) throw new Incomplete(`policy: the protected snapshot lacks its declared policy path ${p}`);
  const push = (rule, p, message, severity = 'error') => out.push({ tool: 'slop-check', rule: `policy/${rule}`, path: p, line: 0, message, severity, fp: message });
  const declared = [...new Set([...baseCfg.policy.paths, ...cfg.policy.paths])], baselineDirs = [cfg.baseline.dir, baseCfg.baseline.dir], contracts = [cfg.logs.contract, baseCfg.logs.contract];
  const filesA = baselineFiles(base, baseCfg, baseDir), filesB = baselineFiles(tree, cfg, tree.root), baseRows = [...filesA.values()].flat(), candRows = [...filesB.values()].flat();
  for (const f of filesA.keys()) if (!filesB.has(f)) push('weakening', f, 'removes a baseline file');
  const files = [...new Set([...base.files, ...tree.files].filter((f) => under(f, declared)))].sort(sortBy);
  for (const f of files) {
    const a = path.join(baseDir, f), b = path.join(tree.root, f), inA = base.exists(f), inB = tree.exists(f);
    if (under(f, baselineDirs) && f.endsWith('.jsonl')) continue;
    if (contracts.includes(f) && inA && inB) {
      const ev = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')).events ?? {}; } catch { throw new Incomplete(`policy: ${p} is not valid JSON`); } }, A = ev(a), B = ev(b);
      for (const [name, spec] of Object.entries(A)) {
        const now = B[name];
        if (!now) { push('weakening', f, `removes published event "${name}"`); continue; }
        for (const k of spec.fields ?? []) if (!(now.fields ?? []).includes(k)) push('weakening', f, `event "${name}" stops requiring field "${k}"`);
        for (const k of spec.optional ?? []) if (![...(now.fields ?? []), ...(now.optional ?? [])].includes(k)) push('weakening', f, `event "${name}" removes field "${k}"`);
        for (const k of now.spread ?? []) if (!(spec.spread ?? []).includes(k)) push('weakening', f, `event "${name}" lets field "${k}" arrive through a spread`);
      }
      for (const name of Object.keys(B)) if (!A[name]) push('addition', f, `adds event "${name}" (review it)`, 'warning');
      continue;
    }
    const body = (p) => (f.split('/').at(-1) === 'pyproject.toml' ? lintTables(p) : fs.readFileSync(p));
    if (!inA || !inB || !Buffer.from(body(a)).equals(Buffer.from(body(b)))) push('weakening', f, !inA ? 'adds a policy file' : !inB ? 'removes a policy file' : 'edits a policy file (config, rule or allowance change)');
  }
  for (const f of tree.files) {
    const name = f.split('/').at(-1), tools = name === 'pyproject.toml' && LINT_TABLE.test(tree.read(f));
    if ((TOOL_CONFIG.test(name) || tools) && !under(f, declared) && !tree.skip(f)) push('weakening', f, 'a tool reads this configuration, but it is not a declared policy path');
  }
  const A = new Map(baseRows.map((r) => [rowKey(r), r])), B = new Map(candRows.map((r) => [rowKey(r), r]));
  const byA = group(baseRows, (r) => r.path), byB = group(candRows, (r) => r.path), id = (r) => JSON.stringify([r.tool, r.rule, r.fingerprint]);
  const within = (np, op) => byB.get(np).every((r) => byA.get(op).some((o) => id(o) === id(r) && r.count <= o.count)); // nothing new, nothing grew
  const olds = [...byA.keys()].filter((p) => !byB.has(p) && !tree.exists(p)), news = [...byB.keys()].filter((p) => !byA.has(p) && tree.exists(p));
  const moved = new Set(news.filter((np) => { const m = olds.filter((op) => within(np, op)); return m.length === 1 && news.filter((n2) => within(n2, m[0])).length === 1; }));
  for (const [k, r] of B) {
    if (A.get(k)?.message !== undefined && A.get(k).message !== r.message) push('weakening', r.path, `changes the message of baseline row ${r.tool} ${r.rule} (${clip(r.fingerprint)})`); // moves pair on it
    if (r.count <= (A.get(k)?.count ?? 0)) continue;
    if (!A.has(k) && moved.has(r.path)) push('moved', r.path, `baseline row moved with its file: ${r.rule} ${clip(r.fingerprint)}`, 'warning');
    else if (!A.has(k)) push('weakening', r.path, `adds baseline row ${r.tool} ${r.rule} (${clip(r.fingerprint)})`);
    else push('weakening', r.path, `raises baseline count ${A.get(k).count} -> ${r.count} for ${r.rule} (${clip(r.fingerprint)})`);
  }
  return out;
}
