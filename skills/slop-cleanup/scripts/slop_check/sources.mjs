// Source views: JS/TS through oxc-parser and Python through the stdlib emitter.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseSync, visitorKeys } from 'oxc-parser';
import { HERE, Incomplete, JS_EXT, clip } from './base.mjs';

// ---------- JS/TS through oxc-parser (offsets are UTF-16), with function scopes and cross-file constants ----------
export function parseJs(file, src) {
  const r = parseSync(file, src);
  if (r.errors.length) throw new Incomplete(`${file}: cannot parse: ${clip(r.errors[0].message)}`);
  const nl = [0]; for (let i = 0; i < src.length; i++) if (src[i] === '\n') nl.push(i + 1);
  const lineAt = (off) => { let lo = 0, hi = nl.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (nl[mid] <= off) lo = mid; else hi = mid - 1; } return lo + 1; };
  return { program: r.program, lineAt, offsetOf: (line) => nl[line - 1] ?? src.length,
    comments: r.comments.map((c) => ({ line: lineAt(c.start), endLine: lineAt(c.end), text: c.value, own: !src.slice(nl[lineAt(c.start) - 1], c.start).trim() })) };
}
// A node's children, through oxc's own visitor keys (four times faster than enumerating every property).
function* childNodes(n) {
  for (const k of visitorKeys[n.type] ?? Object.keys(n)) {
    const v = n[k];
    if (Array.isArray(v)) { for (const c of v) if (c && typeof c === 'object') yield c; } else if (v && typeof v === 'object' && k !== 'parent') yield v;
  }
}
export function walkAst(node, visit) {
  if (Array.isArray(node)) { for (const n of node) walkAst(n, visit); return; }
  if (!node || typeof node !== 'object') return;
  if (typeof node.type === 'string' && visit(node) === false) return;
  for (const c of childNodes(node)) walkAst(c, visit);
}
export const unwrap = (n) => { while (n && /^(?:TSAsExpression|TSSatisfiesExpression|TSNonNullExpression|ParenthesizedExpression|ChainExpression)$/.test(n.type)) n = n.expression; return n; };
export const strOf = (n) => (n?.type === 'Literal' && typeof n.value === 'string' ? n.value : n?.type === 'TemplateLiteral' && !n.expressions.length ? n.quasis[0].value.cooked : null);
export const keyName = (p) => (p.computed ? strOf(p.key) : p.key.type === 'Identifier' ? p.key.name : p.key.value != null ? String(p.key.value) : null);
const FN = /^(?:FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/;
// Names one function (or the module) binds: const values, parameters, imports, and everything else.
function scopeOf(node, parent) {
  const s = { values: new Map(), params: new Map(), imports: new Map(), other: new Set(), parent };
  const bind = (id, value) => {
    if (id.type !== 'Identifier') { walkAst(id, (n) => { if (n.type === 'Identifier') s.other.add(n.name); }); return; }
    if (value && !s.values.has(id.name) && !s.other.has(id.name)) s.values.set(id.name, value); else { s.values.delete(id.name); s.other.add(id.name); }
  };
  for (const p of node.params ?? []) { const id = p.type === 'AssignmentPattern' ? p.left : p; if (id.type === 'Identifier') s.params.set(id.name, id); else bind(id); }
  walkAst(node.body, (n) => {
    if (FN.test(n.type)) { if (n.id) bind(n.id); return false; }
    if (n.type === 'VariableDeclaration') for (const d of n.declarations) bind(d.id, n.kind === 'const' ? d.init : null);
    if (n.type === 'ClassDeclaration' && n.id) bind(n.id);
    if (n.type === 'ImportDeclaration') for (const sp of n.specifiers) {
      if (sp.type === 'ImportSpecifier') s.imports.set(sp.local.name, { source: n.source.value, name: sp.imported.name ?? sp.imported.value }); else s.other.add(sp.local.name);
    }
  });
  return s;
}
const MODULES = new Map(); // tree path -> parsed module, for constants imported between scanned files
function lookup(name, scope, file) {
  for (let s = scope; s; s = s.parent) {
    if (s.other.has(name)) return null;
    if (s.params.has(name)) return { param: s.params.get(name) };
    if (s.values.has(name)) return { value: s.values.get(name), scope: s, file };
    if (s.imports.has(name)) {
      const { source, name: imported } = s.imports.get(name), base = path.posix.join(path.posix.dirname(file), source);
      const target = [base, base.replace(/\.[cm]?js$/, '.ts'), base.replace(/\.[cm]?js$/, '.tsx'), `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}/index.ts`].find((c) => MODULES.has(c));
      const mod = target && MODULES.get(target);
      return mod && mod.scope.values.has(imported) ? { value: mod.scope.values.get(imported), scope: mod.scope, file: target } : null;
    }
  }
  return null;
}
// The literal strings an expression can be, or null when that is not knowable statically.
function strings(node, scope, file, depth = 0) {
  const n = unwrap(node);
  if (!n || depth > 8) return null;
  if (strOf(n) != null) return [strOf(n)];
  if (n.type === 'ConditionalExpression') { const a = strings(n.consequent, scope, file, depth + 1), b = strings(n.alternate, scope, file, depth + 1); return a && b ? [...a, ...b] : null; }
  if (n.type === 'Identifier') {
    const b = lookup(n.name, scope, file);
    if (b?.value) return strings(b.value, b.scope, b.file, depth + 1);
    const t = b?.param?.typeAnnotation?.typeAnnotation, types = t?.type === 'TSUnionType' ? t.types : t ? [t] : [];
    const lits = types.map((x) => (x.type === 'TSLiteralType' ? strOf(x.literal) : null));
    return lits.length && lits.every((x) => x != null) ? lits : null; // a parameter typed as a union of string literals
  }
  if (n.type === 'MemberExpression' && !n.computed) {
    const o = objectOf(n.object, scope, file, depth + 1), p = o?.obj.properties.find((q) => q.type === 'Property' && keyName(q) === n.property.name);
    return p ? strings(p.value, o.scope, o.file, depth + 1) : null;
  }
  return null;
}
function objectOf(node, scope, file, depth = 0) {
  const n = unwrap(node);
  if (n?.type === 'ObjectExpression') return { obj: n, scope, file };
  const b = n?.type === 'Identifier' && depth < 8 ? lookup(n.name, scope, file) : null;
  return b?.value ? objectOf(b.value, b.scope, b.file, depth + 1) : null;
}
function rootIsLogger(node, scope, file, loggers, depth = 0) {
  const n = unwrap(node);
  if (!n || depth > 8) return false;
  if (n.type === 'CallExpression') return rootIsLogger(n.callee, scope, file, loggers, depth + 1); // telemetry.child({}).info
  if (n.type === 'MemberExpression') return (!n.computed && loggers.has(n.property.name)) || rootIsLogger(n.object, scope, file, loggers, depth + 1);
  if (n.type !== 'Identifier') return false;
  if (loggers.has(n.name)) return true;
  const b = lookup(n.name, scope, file); // const child = telemetry.child(...)
  return Boolean(b?.value) && rootIsLogger(b.value, b.scope, b.file, loggers, depth + 1);
}
const SQL_WORD = /\b(?:select|insert|update|delete|from|join|into|returning|where)\b/i;
const DYNAMIC = /^(?:TemplateLiteral|BinaryExpression|CallExpression|NewExpression|TaggedTemplateExpression|SpreadElement)$/;
function jsView(file, cfg) {
  const mod = MODULES.get(file), { program, comments, lineAt, offsetOf, src } = mod;
  const loggers = new Set(cfg.logs.loggers), levels = new Set(cfg.logs.levels), logs = [], sql = [], members = new Set(), symbols = [], consumed = new Set();
  const site = (n, text, resolved) => { if (SQL_WORD.test(text)) sql.push({ line: lineAt(n.start), text, idents: [], resolved }); };
  const visit = (n, scope, symbol) => {
    const named = (n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id ? (symbol ? `${symbol}.${n.id.name}` : n.id.name) : symbol;
    if (FN.test(n.type)) { scope = scopeOf(n, scope); symbols.push({ start: n.start, end: n.end, name: named || '(anonymous)' }); }
    if (n.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier') members.add(`${n.object.name}.${n.property.name}`);
    if (!consumed.has(n)) {
      if (n.type === 'TaggedTemplateExpression') { // holes are bound parameters, unless a call builds an identifier there
        consumed.add(n.quasi);
        site(n, n.quasi.quasis.map((q) => q.value.cooked ?? q.value.raw).join(' $? '), !n.quasi.expressions.some((e) => unwrap(e).type === 'CallExpression'));
      }
      else if (n.type === 'TemplateLiteral') site(n, n.quasis.map((q) => q.value.cooked ?? q.value.raw).join(' $? '), !n.expressions.length);
      else if (n.type === 'BinaryExpression' && n.operator === '+') {
        const parts = []; walkAst(n, (m) => { consumed.add(m); if (m.type === 'BinaryExpression' && m.operator === '+') return; parts.push(m); return false; });
        site(n, parts.map((p) => strOf(p) ?? ' $? ').join(''), parts.every((p) => strOf(p) != null));
      } else if (n.type === 'Literal' && typeof n.value === 'string') site(n, n.value, true);
    }
    const callee = n.type === 'CallExpression' ? unwrap(n.callee) : null;
    if (callee?.type === 'MemberExpression' && !callee.computed && levels.has(callee.property.name) && rootIsLogger(callee.object, scope, file, loggers)) {
      const ev = n.arguments[cfg.logs.event_arg], fa = n.arguments[cfg.logs.fields_arg], vals = ev && strings(ev, scope, file);
      const obj = fa ? objectOf(fa, scope, file) : null, named_ = obj ? obj.obj.properties.filter((p) => p.type === 'Property' && keyName(p) != null) : [];
      if (ev) logs.push({ line: lineAt(n.start), event: vals ? { kind: 'literal', values: vals } : { kind: 'dynamic', variable: !DYNAMIC.test(unwrap(ev).type) },
        fields: named_.map(keyName), spread: Boolean(fa) && (!obj || named_.length !== obj.obj.properties.length) });
    }
    const hint = (c) => (n.type === 'VariableDeclarator' && c === n.init && n.id.type === 'Identifier' ? n.id.name
      : (n.type === 'Property' || n.type === 'MethodDefinition' || n.type === 'PropertyDefinition') && c === n.value ? keyName(n) : null);
    for (const c of childNodes(n)) if (typeof c.type === 'string') { const h = hint(c); visit(c, scope, h ? (named ? `${named}.${h}` : h) : named); }
  };
  visit(program, mod.scope, '');
  const symbolAt = (line) => { const off = offsetOf(line); let best = null; for (const s of symbols) if (s.start <= off && off < s.end && (!best || s.start >= best.start)) best = s; return best?.name ?? ''; };
  return { src, comments, logs, sql, members, symbolAt };
}

// ---------- the Python emitter (stdlib ast + tokenize, isolated, the reviewer's interpreter) ----------
// The interpreter: SLOP_CHECK_PYTHON, else python3.15 (the default), python3.14 (the floor) or python3 from PATH.
let onPath;
export const PYTHON = () => process.env.SLOP_CHECK_PYTHON
  || (onPath ??= ['python3.15', 'python3.14'].find((n) => (process.env.PATH ?? '').split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, n)))) ?? 'python3');
function emitPython(tree, cfg, files) {
  if (!files.length) return new Map();
  const input = JSON.stringify({ root: tree.root, files, loggers: cfg.logs.loggers, levels: cfg.logs.levels, event_arg: cfg.logs.event_arg, fields_arg: cfg.logs.fields_arg });
  const r = spawnSync(PYTHON(), ['-I', '-S', '-B', path.join(HERE, 'emit_py.py')], { input, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Incomplete(`python emitter failed (${PYTHON()}): ${clip(r.stderr || r.error?.message)}`);
  const by = new Map(files.map((f) => [f, { src: tree.read(f), comments: [], logs: [], sql: [], members: new Set(), symbols: [] }]));
  for (const l of r.stdout.split('\n').filter(Boolean)) {
    const rec = JSON.parse(l), slot = by.get(rec.path);
    if (rec.kind === 'error') throw new Incomplete(`${rec.path}: ${rec.message}`);
    ({ log: slot.logs, sql: slot.sql, symbol: slot.symbols }[rec.kind] ?? slot.comments).push(rec.kind === 'comment' ? { ...rec, own: rec.own_line } : rec);
  }
  for (const v of by.values()) v.symbolAt = (line) => v.symbols.filter((s) => s.line <= line && line <= s.end).sort((a, b) => b.line - a.line)[0]?.name ?? '';
  return by;
}
// One parsed view per source file: comments, log calls, SQL candidates and symbols, for both stacks.
export function parseSources(tree, cfg) {
  const out = emitPython(tree, cfg, tree.sources.filter((f) => f.endsWith('.py'))), js = tree.sources.filter((f) => JS_EXT.test(f));
  MODULES.clear();
  for (const f of js) { const src = tree.read(f), p = parseJs(f, src); MODULES.set(f, { ...p, src, scope: scopeOf({ body: p.program.body }, null) }); }
  for (const f of js) out.set(f, jsView(f, cfg));
  return out;
}
