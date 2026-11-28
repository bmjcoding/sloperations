// Shared helpers, cleanup.toml, and the frozen tree index.
import fs from 'node:fs';
import path from 'node:path';

export const HERE = import.meta.dirname;
export class Incomplete extends Error {}
export class Usage extends Error {}
export const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const clip = (s) => norm(s).slice(0, 200);
export const sortBy = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const JS_EXT = /\.(?:[cm]?[jt]sx?)$/;
const CODE_EXT = /\.(?:[cm]?[jt]sx?|py)$/;
export const CHECKS = ['docs', 'comments', 'logs', 'schema', 'files'];
const INDEX_SKIP = new Set(['.git', 'node_modules', '.venv', 'venv']);
export const SCAN_SKIP = new Set(['__pycache__', '.slop']);
export const under = (f, roots) => roots.some((r) => { const d = path.posix.normalize(r).replace(/\/+$/, ''); return d === '.' || f === d || f.startsWith(`${d}/`); });
export const group = (items, key) => Map.groupBy(items, key);
export const blankTrackers = (s) => s.replace(/\b(TODO|FIXME)\([^)]*\)/g, (m, w) => w + ' '.repeat(m.length - w.length)); // tracker IDs are not history

// ---------- config: the TOML subset cleanup.toml uses (tables, strings, numbers, booleans, arrays) ----------
function tomlValue(v) {
  let out = '', depth = 0;
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (c === "'") { const j = v.indexOf("'", i + 1); if (j < 0) return null; out += JSON.stringify(v.slice(i + 1, j)); i = j; }
    else if (c === '"') { let j = i + 1; while (j < v.length && v[j] !== '"') j += v[j] === '\\' ? 2 : 1; if (j >= v.length) return null; out += v.slice(i, j + 1); i = j; }
    else if (c === '#') { while (i + 1 < v.length && v[i + 1] !== '\n') i++; } // a comment runs to its line end
    else { if (c === '[') depth++; if (c === ']') depth--; out += c; }
  }
  return depth > 0 ? null : out.replace(/,\s*\]/g, ']').trim();
}
function parseToml(text, file = 'cleanup.toml') {
  const root = {}; let cur = root; const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim(), at = i + 1;
    if (!l || l.startsWith('#')) continue;
    let m = l.match(/^\[([\w.-]+)\]\s*(?:#.*)?$/);
    if (m) { cur = root; for (const k of m[1].split('.')) cur = cur[k] ??= {}; continue; }
    m = l.match(/^([\w-]+)\s*=\s*(.*)$/);
    if (!m) throw new Usage(`${file}:${at}: cannot parse "${l}"`);
    let raw = m[2], json = tomlValue(raw);
    while (json === null && i + 1 < lines.length) { raw += '\n' + lines[++i]; json = tomlValue(raw); }
    if (json === null || json === '') throw new Usage(`${file}:${at}: unterminated or empty value for ${m[1]}`);
    try { cur[m[1]] = JSON.parse(json); } catch { throw new Usage(`${file}:${at}: bad value for ${m[1]}`); }
  }
  return root;
}
const DEFAULTS = {
  repo: { source_roots: [], test_roots: [], exclude: [], fixtures: ['**/fixtures'], vendor_payloads: [], build_outputs: [], escalation_owner: '', merge_authority: '', branch_authority: '' },
  checks: { required: CHECKS },
  docs: { roots: [], history_exclude: ['**/adr/**', '**/CHANGELOG.md', 'docs/debt-log.md'], external_prefixes: [] },
  comments: { tracker: '#\\d+|[A-Z][A-Z0-9]+-\\d+|https?://', markers: 'warning' },
  logs: { loggers: ['log', 'logger'], levels: ['trace', 'debug', 'info', 'warn', 'warning', 'error', 'exception', 'critical', 'fatal'],
    contract: 'log-contract.json', event_arg: 0, fields_arg: 1, secret_words: ['password', 'passwd', 'token', 'authorization', 'cookie', 'secret', 'apikey', 'privatekey'] },
  schema: { orm: 'none', production_dialect: 'postgresql', schemas: ['public'], schema_files: [], migrations: '',
    expected_heads: 1, require_physical_primary_key: false, casing: 'none', target_metadata: '', model_packages: [] },
  files: { forbid: [], need: [], require: [], deny: [] },
  baseline: { dir: '.slop/baseline', reports: {} },
  policy: { paths: [] },
};
const CHOICES = { 'schema.orm': ['drizzle', 'alembic', 'none'], 'comments.markers': ['warning', 'error'], 'schema.casing': ['none', 'snake_case'] };
export function loadConfig(root) {
  const file = path.join(root, 'cleanup.toml');
  if (!fs.existsSync(file)) throw new Incomplete(`no cleanup.toml in ${root}: frame the run first`);
  const raw = parseToml(fs.readFileSync(file, 'utf8')), cfg = {};
  for (const sec of Object.keys(raw)) if (!(sec in DEFAULTS)) throw new Usage(`cleanup.toml: unknown section [${sec}]`);
  for (const [sec, defs] of Object.entries(DEFAULTS)) {
    const got = raw[sec] ?? {}; cfg[sec] = {};
    for (const k of Object.keys(got)) if (!(k in defs)) throw new Usage(`cleanup.toml: unknown key ${sec}.${k}`);
    for (const [k, d] of Object.entries(defs)) {
      const v = got[k] ?? structuredClone(d);
      const ok = k === 'expected_heads' ? Number.isInteger(v) || (Array.isArray(v) && v.every((x) => typeof x === 'string'))
        : k === 'reports' ? v && typeof v === 'object' && !Array.isArray(v)
          : sec === 'files' && k !== 'forbid' ? Array.isArray(v) && v.every((x) => Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === 'string'))
          : Array.isArray(d) ? Array.isArray(v) && v.every((x) => typeof x === 'string') : typeof v === typeof d;
      if (!ok) throw new Usage(`cleanup.toml: ${sec}.${k} has the wrong type`);
      if (CHOICES[`${sec}.${k}`] && !CHOICES[`${sec}.${k}`].includes(v)) throw new Usage(`cleanup.toml: ${sec}.${k} must be one of ${CHOICES[`${sec}.${k}`].join(', ')}`);
      cfg[sec][k] = v;
    }
  }
  for (const c of cfg.checks.required) if (!CHECKS.includes(c)) throw new Usage(`cleanup.toml: unknown check "${c}" in [checks] required`);
  for (const [name, v] of Object.entries(cfg.baseline.reports)) { // [baseline.reports.<tool>]: file, cwd, and format (the reader; default: the tool)
    const spec = typeof v === 'string' ? { file: v } : v;
    if (typeof spec.file !== 'string' || Object.keys(spec).some((k) => !['file', 'cwd', 'format'].includes(k))) throw new Usage(`cleanup.toml: [baseline.reports.${name}] takes file, cwd and format`);
    cfg.baseline.reports[name] = { file: spec.file, cwd: spec.cwd ?? '.', format: spec.format ?? name };
  }
  if (!cfg.policy.paths.length) cfg.policy.paths = ['cleanup.toml', cfg.baseline.dir, cfg.logs.contract];
  return cfg;
}

// ---------- the frozen tree: a case-exact index; symbolic links are absent, never followed ----------
// prune(dir): the folder is listed but never entered, because the config already drops everything under it.
export function indexTree(root, prune = () => false) {
  const files = [], dirs = new Set();
  const visit = (rel) => {
    for (const name of fs.readdirSync(path.join(root, rel)).sort(sortBy)) {
      if (INDEX_SKIP.has(name)) continue;
      const r = rel ? `${rel}/${name}` : name, st = fs.lstatSync(path.join(root, r));
      if (st.isDirectory()) { dirs.add(r); if (!prune(r)) visit(r); } else if (st.isFile()) files.push(r);
    }
  };
  visit('');
  const set = new Set(files);
  const exists = (p) => { const n = path.posix.normalize(p).replace(/\/+$/, ''); return !n.startsWith('..') && !n.startsWith('/') && (n === '.' || set.has(n) || dirs.has(n)); };
  return { files, dirs, exists };
}
export function globRe(glob) {
  const g = glob.replace(/\/+$/, ''); let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') { re += g[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += g[i + 2] === '/' ? 2 : 1; }
    else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}(?:/.*)?$`);
}
export const matcher = (globs) => { const res = globs.map(globRe); return (p) => res.some((r) => r.test(p)); };
export function makeTree(root, cfg, checks) {
  const dropped = matcher([...cfg.repo.exclude, ...cfg.repo.vendor_payloads, ...cfg.repo.build_outputs]), fx = matcher(cfg.repo.fixtures);
  const isFixture = (p) => under(p, cfg.repo.test_roots) && fx(p), skip = (p) => dropped(p) || isFixture(p); // fixtures are test input only under a test root
  const codeRoots = [...cfg.repo.source_roots, ...cfg.repo.test_roots], roots = [...codeRoots, ...(checks.includes('docs') ? cfg.docs.roots : [])];
  // Enter no folder whose every possible path is skipped, unless a declared root lies inside it.
  const idx = indexTree(root, (d) => skip(`${d}/\0`) && skip(`${d}/\0/\0.\0`) && !roots.some((r) => under(r, [d])));
  const fixtureDirs = [...idx.dirs].filter((d) => isFixture(d) && !isFixture(path.posix.dirname(d))).sort(sortBy);
  const empty = [checks.includes('docs') && !cfg.docs.roots.length && '[docs] roots', (checks.includes('comments') || checks.includes('logs')) && !codeRoots.length && '[repo] source_roots and test_roots'].filter(Boolean);
  if (empty.length) throw new Incomplete(`a required check has no input: ${empty.join(' and ')} is empty`);
  const missing = roots.filter((r) => !idx.exists(r));
  if (missing.length) throw new Incomplete(`declared root missing: ${missing.join(', ')}`);
  const scannable = (f) => !skip(f) && !f.split('/').some((s) => SCAN_SKIP.has(s));
  const migrations = cfg.schema.migrations ? [cfg.schema.migrations] : [];
  if (checks.includes('comments') || checks.includes('logs')) {
    const loose = idx.files.filter((f) => CODE_EXT.test(f) && scannable(f) && !under(f, [...codeRoots, ...cfg.schema.schema_files, ...migrations]));
    if (loose.length) throw new Incomplete(`code outside every declared root: ${loose.slice(0, 5).join(', ')}${loose.length > 5 ? ` and ${loose.length - 5} more` : ''}; add a root or an exclude`);
  }
  const pick = (re, rs) => idx.files.filter((f) => re.test(f) && scannable(f) && under(f, rs));
  return { root, skip, fixtureDirs, exists: idx.exists, files: idx.files, read: (f) => fs.readFileSync(path.join(root, f), 'utf8'),
    sources: pick(CODE_EXT, codeRoots), docs: pick(/\.mdx?$/i, cfg.docs.roots),
    sqlFiles: pick(/\.sql$/i, cfg.repo.source_roots).filter((f) => !under(f, migrations)),
    endsWith: (p) => idx.files.some((f) => f.endsWith(`/${p}`)) || [...idx.dirs].some((d) => d.endsWith(`/${p.replace(/\/+$/, '')}`)) };
}
