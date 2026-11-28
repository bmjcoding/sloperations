// The advisory column inventory (never blocking).
import { clip, group, matcher, sortBy } from './base.mjs';
import { checkSchema } from './schema.mjs';
import { parseSources } from './sources.mjs';

const identsOf = (sql) => [...sql.matchAll(/"((?:[^"]|"")+)"|([A-Za-z_][\w$]*)/g)].map((m) => (m[1] ? m[1].replace(/""/g, '"') : m[2].toLowerCase()));
const NOT_ALIAS = new Set('where join inner left right full outer cross natural lateral on using group order limit offset having union except intersect returning set values for window fetch select from'.split(' '));
// The tables a "*" reads: "select *" reads the FROM and JOIN tables at its own depth; "t.*" reads t (or the table aliased t);
// "returning *" reads the INSERT, UPDATE or DELETE target. A star that resolves to no table marks every table named.
function starTables(clean) {
  const toks = [], from = []; let depth = 0;
  for (const m of clean.matchAll(/"((?:[^"]|"")+)"|([A-Za-z_][\w$]*)|([()*.,])/g)) {
    if (m[3] === ')') depth--;
    toks.push({ v: m[1] ? m[1].replace(/""/g, '"') : m[2] ? m[2].toLowerCase() : m[3], quoted: Boolean(m[1]), depth });
    if (m[3] === '(') depth++;
  }
  const ident = (t) => t && (t.quoted || /^[a-z_]/.test(t.v));
  toks.forEach((t, i) => {
    if (t.quoted || !/^(?:from|join|update|into)$/.test(t.v)) return;
    for (let j = i + 1; ident(toks[j]); ) { // FROM a [AS] x [, b [AS] y]...; schema-qualified names keep their last part
      while (toks[j + 1]?.v === '.' && ident(toks[j + 2])) j += 2;
      const table = toks[j].v; let k = j + 1;
      if (toks[k]?.v === 'as') k++;
      const alias = ident(toks[k]) && !NOT_ALIAS.has(toks[k].v) ? toks[k].v : null;
      from.push({ table, alias, depth: t.depth, at: i, write: t.v !== 'from' && t.v !== 'join' });
      j = alias ? k + 1 : k;
      if (toks[j]?.v !== ',' || t.v !== 'from') break;
      j++;
    }
  });
  const out = new Set(); let any = false;
  toks.forEach((t, i) => {
    if (t.v !== '*' || t.quoted) return;
    const prev = toks[i - 1]?.v, prev2 = toks[i - 2]?.v;
    if (prev === '.' && ident(toks[i - 2])) { any = true; out.add(from.find((x) => x.alias === prev2)?.table ?? prev2); }
    else if (prev === 'select' || (prev === 'distinct' && prev2 === 'select')) {
      any = true;
      const end = toks.findIndex((x, j) => j > i && x.depth < t.depth);
      for (const x of from) if (!x.write && x.depth === t.depth && x.at > i && (end < 0 || x.at < end)) out.add(x.table);
    } else if (prev === 'returning') { any = true; for (const x of from) if (x.depth === t.depth && x.at < i && (x.write || toks[x.at - 1]?.v === 'delete')) out.add(x.table); }
  });
  return any && !out.size ? null : out;
}
function sqlIdents(text) {
  const clean = text.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'/g, ' '), ids = identsOf(clean);
  // Write-only names: every name in an INSERT that reads nothing back, or an UPDATE's SET targets.
  let reads = ids;
  if (/^\s*insert\b/i.test(clean) && !/\b(?:select|returning)\b/i.test(clean)) reads = [];
  else if (/^\s*update\b/i.test(clean)) reads = identsOf(clean.replace(/(\bset\b|,)(\s*)("(?:[^"]|"")+"|[A-Za-z_][\w$]*)(\s*=)(?!=)/gi, (m, a, b, c, d) => a + b + ' '.repeat(c.length) + d));
  const star = starTables(clean);
  return { ids: new Set(ids), reads: new Set(reads), starTables: star ?? new Set(ids) };
}
export async function inventory(tree, cfg, command) {
  const { catalog, decl, show } = await checkSchema(tree, cfg, command), parsed = parseSources(tree, cfg);
  const skip = matcher([...cfg.repo.test_roots, ...cfg.schema.schema_files, ...(cfg.schema.migrations ? [cfg.schema.migrations] : [])]);
  const sites = [], members = new Set();
  const add = (f, s) => sites.push({ f, ...s, ...sqlIdents([s.text, ...s.idents.map((i) => `"${i}"`)].join(' ')) });
  for (const [f, v] of parsed) if (!skip(f)) { for (const s of v.sql) add(f, s); for (const m of v.members) members.add(m); }
  for (const f of tree.sqlFiles) add(f, { line: 1, text: tree.read(f), idents: [], resolved: true });
  const names = new Set([...catalog.values()].map((t) => t.name)), shape = (t) => [...t.columns.keys()].filter((c) => !t.pk.includes(c)).sort().join(',');
  const shapes = group([...catalog].filter(([, t]) => shape(t).includes(',')), ([, t]) => shape(t)), rows = [];
  const byTable = new Map(), generic = []; // each site once, under the tables it names; a site naming no table counts for every table
  for (const s of sites) { const named = [...s.ids].filter((x) => names.has(x)); if (!named.length) generic.push(s); for (const n of named) (byTable.get(n) ?? byTable.set(n, []).get(n)).push(s); }
  for (const [k, info] of [...catalog].sort(([a], [b]) => sortBy(a, b))) {
    const t = info.name, mine = [...(byTable.get(t) ?? []), ...generic], orm = decl.tables?.[k]?.orm;
    const twins = (shapes.get(shape(info)) ?? []).filter(([o]) => o !== k).map(([o]) => show(o)), star = mine.some((s) => s.starTables.has(t));
    for (const [c, col] of [...info.columns].sort(([a], [b]) => sortBy(a, b))) {
      const refs = mine.filter((s) => s.resolved && s.ids.has(c)), key = decl.tables?.[k]?.columns?.[c]?.key, viaOrm = Boolean(orm && key && members.has(`${orm}.${key}`));
      const notes = [col.default != null && 'has a database default', info.pk.includes(c) && 'primary key', star && 'its table is read through SELECT * or RETURNING *',
        refs.length && !star && refs.every((s) => !s.reads.has(c)) && !viaOrm && 'written but never read (only INSERT columns or UPDATE SET targets name it)', (decl.associations ?? []).includes(k) && 'association table (ORM-managed)',
        twins.length && `same column shape as ${twins.join(', ')}; compare for a redundant fact`].filter(Boolean);
      const status = refs.length || viaOrm ? 'referenced' : star ? 'inconclusive' : mine.some((s) => !s.resolved) ? 'unresolved' : 'unreferenced';
      rows.push({ table: show(k), column: c, status, notes });
    }
  }
  return { rows, unresolved: sites.filter((s) => !s.resolved).map((s) => ({ path: s.f, line: s.line, sql: clip(s.text) })) };
}
