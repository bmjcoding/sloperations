// Check 3: schema.
import crypto from 'node:crypto';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { HERE, Incomplete, SCAN_SKIP, clip, norm, under } from './base.mjs';
import { PYTHON } from './sources.mjs';

// ---------- check 3: schema (declared vs migrated catalog, hazards, revision graph, inventory) ----------
function migrationsDigest(tree, cfg) {
  const dir = cfg.schema.migrations;
  if (!dir || !tree.exists(dir)) throw new Incomplete(`schema: [schema] migrations must name the migrations folder (got "${dir}")`);
  const h = crypto.createHash('sha256');
  for (const f of tree.files.filter((x) => under(x, [dir]) && !x.split('/').some((s) => SCAN_SKIP.has(s)))) h.update(`${f}\0${tree.read(f)}\0`);
  return h.digest('hex');
}
export function catalogQuery(tree, cfg) {
  const lit = (s) => `'${String(s).replace(/'/g, "''")}'`, schemas = `array[${cfg.schema.schemas.map(lit).join(', ')}]::text[]`;
  const version = cfg.schema.orm === 'alembic' ? `,\n 'alembic_version', (select coalesce(json_agg(version_num order by version_num), '[]'::json) from "${cfg.schema.schemas[0].replace(/"/g, '""')}".alembic_version)` : '';
  return `select json_build_object(
 'migrations_digest', ${lit(migrationsDigest(tree, cfg))},
 'server_version_num', current_setting('server_version_num')::int,
 'columns', coalesce((select json_agg(json_build_object('schema', c.table_schema, 'table', c.table_name, 'column', c.column_name, 'nullable', c.is_nullable = 'YES', 'type', c.data_type, 'default', c.column_default) order by c.table_schema, c.table_name, c.column_name)
   from information_schema.columns c join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
   where t.table_type = 'BASE TABLE' and c.table_schema = any(${schemas})), '[]'::json),
 'indexes', coalesce((select json_agg(json_build_object('schema', n.nspname, 'table', r.relname, 'name', ix.relname, 'primary', i.indisprimary, 'unique', i.indisunique,
     'columns', (select json_agg(a.attname order by a.attname) from pg_attribute a where a.attrelid = r.oid and a.attnum = any(i.indkey))) order by n.nspname, r.relname, ix.relname)
   from pg_index i join pg_class r on r.oid = i.indrelid join pg_class ix on ix.oid = i.indexrelid join pg_namespace n on n.oid = r.relnamespace where n.nspname = any(${schemas})), '[]'::json)${version});`;
}
const BOOKKEEPING = new Set(['alembic_version', '__drizzle_migrations']);
function loadCatalog(tree, cfg, heads, command) {
  if (cfg.schema.production_dialect !== 'postgresql') throw new Incomplete(`schema: production dialect ${cfg.schema.production_dialect} has no catalog reader; review it by hand (manual-review-required)`);
  const file = 'the --catalog-command output', redo = 'apply the migrations to a disposable PostgreSQL and pass --catalog-command "psql ... $DATABASE_URL"';
  if (!command) throw new Incomplete(`schema: no --catalog-command; ${redo}`);
  // The reviewer's command reads the catalog query on stdin, in the repository root; no file in the tree is evidence.
  const r = spawnSync(command, { shell: true, cwd: tree.root, input: catalogQuery(tree, cfg), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 300000 });
  if (r.status !== 0) throw new Incomplete(`schema: --catalog-command failed (exit ${r.status}): ${clip(r.stderr || r.error?.message)}`);
  const text = r.stdout;
  let raw; try { raw = JSON.parse(text); } catch { throw new Incomplete(`schema: ${file} is not valid JSON; ${redo}`); }
  const good = raw && Array.isArray(raw.columns) && raw.columns.length && Array.isArray(raw.indexes)
    && raw.columns.every((c) => typeof c.schema === 'string' && typeof c.table === 'string' && typeof c.column === 'string' && typeof c.nullable === 'boolean');
  if (!good) throw new Incomplete(`schema: ${file} has no migrated columns or an unknown shape; ${redo}`);
  if (!(raw.server_version_num >= 170000)) throw new Incomplete(`schema: ${file} comes from PostgreSQL ${raw.server_version_num ? Math.floor(raw.server_version_num / 10000) : '(unknown)'}; the floor is 17`);
  if (raw.migrations_digest !== migrationsDigest(tree, cfg)) throw new Incomplete(`schema: ${file} was not dumped from the current migrations; ${redo}`);
  if (heads && JSON.stringify([...(raw.alembic_version ?? [])].sort()) !== JSON.stringify([...heads].sort())) throw new Incomplete(`schema: the dumped database is at ${JSON.stringify(raw.alembic_version ?? null)}, not the heads ${JSON.stringify(heads)}; ${redo}`);
  const tables = new Map();
  for (const c of raw.columns) if (!BOOKKEEPING.has(c.table)) { const k = `${c.schema}.${c.table}`; (tables.get(k) ?? tables.set(k, { name: c.table, columns: new Map(), pk: [], unique: [] }).get(k)).columns.set(c.column, c); }
  if (!tables.size) throw new Incomplete(`schema: ${file} holds no application tables in ${cfg.schema.schemas.join(', ')}, only bookkeeping; ${redo}`);
  for (const i of raw.indexes) { const t = tables.get(`${i.schema}.${i.table}`); if (t && i.primary) t.pk = i.columns ?? []; else if (t && i.unique) t.unique.push(i.columns ?? []); }
  return tables;
}
function runHelper(tree, cfg, models) {
  const py = models ? process.env.SLOP_CHECK_MODELS_PYTHON : PYTHON(), args = [...(models ? ['-B'] : ['-I', '-S', '-B']), path.join(HERE, 'alembic_helper.py'), ...(models ? ['--models'] : [])];
  if (!py) throw new Incomplete('schema: target_metadata is set; point SLOP_CHECK_MODELS_PYTHON at the repository test environment interpreter to compare models');
  const r = spawnSync(py, args, { cwd: tree.root, input: JSON.stringify(cfg.schema), encoding: 'utf8' });
  if (r.status !== 0) throw new Incomplete(`alembic helper failed (${py}): ${clip(r.stderr || r.error?.message)}`);
  return JSON.parse(r.stdout);
}
async function declaredSchema(tree, cfg) {
  if (cfg.schema.orm === 'drizzle') return (await import('./drizzle.mjs')).declared(tree, cfg);
  const graph = runHelper(tree, cfg, false);
  if (!cfg.schema.target_metadata) {
    return { tables: null, heads: graph.heads, findings: graph.findings,
      notes: ['schema: no target_metadata in cleanup.toml, so the model-versus-migration comparison is skipped; the migrated catalog is the schema of record'] };
  }
  const m = runHelper(tree, cfg, true);
  return { tables: m.tables ?? null, mappers: m.mappers ?? [], associations: m.associations ?? [], heads: graph.heads, findings: [...graph.findings, ...m.findings], notes: [] };
}
export async function checkSchema(tree, cfg, command) {
  if (cfg.schema.orm === 'none') throw new Incomplete('schema is a required check but [schema] orm is "none"; set orm or drop schema from [checks] required');
  const decl = await declaredSchema(tree, cfg), graphOk = !decl.findings.some((f) => /heads|chain|cycle|duplicate-revision/.test(f.rule)); // a broken graph is the finding
  const catalog = loadCatalog(tree, cfg, cfg.schema.orm === 'alembic' && graphOk ? decl.heads : null, command);
  const out = decl.findings.map((f) => ({ ...f, fp: norm(f.fp ?? f.message) })), multi = cfg.schema.schemas.length > 1;
  const show = (k) => (multi ? k : k.slice(k.indexOf('.') + 1));
  const where = cfg.schema.schema_files[0] || cfg.schema.target_metadata || cfg.schema.migrations || 'cleanup.toml';
  const push = (rule, message, fp, severity = 'error') => out.push({ rule: `schema/${rule}`, path: where, line: 0, message, fp, severity });
  for (const [t, info] of catalog) if (!info.pk.length) push('no-primary-key', `table ${show(t)} has no physical primary key`, t, cfg.schema.require_physical_primary_key ? 'error' : 'warning');
  if (decl.tables) {
    for (const [t, d] of Object.entries(decl.tables)) {
      const live = catalog.get(t);
      if (!live) { push('missing-table', `declared table ${show(t)} is not in the migrated catalog`, t); continue; }
      for (const [c, col] of Object.entries(d.columns)) {
        const lc = live.columns.get(c);
        if (!lc) push('missing-column', `declared column ${show(t)}.${c} is not in the migrated catalog`, `${t}.${c}`);
        else if (lc.nullable !== col.nullable) push('nullability', `${show(t)}.${c} is ${col.nullable ? 'nullable' : 'not null'} in the schema but ${lc.nullable ? 'nullable' : 'not null'} after migrating`, `${t}.${c}`);
      }
      for (const c of live.columns.keys()) if (!(c in d.columns)) push('undeclared-column', `migrated column ${show(t)}.${c} is not declared in the schema`, `${t}.${c}`);
    }
    for (const t of catalog.keys()) if (!(t in decl.tables)) push('undeclared-table', `migrated table ${show(t)} is not declared in the schema`, t);
  }
  for (const m of decl.mappers ?? []) { // a mapper key needs a primary key or a NOT NULL unique index behind it
    const live = catalog.get(m.table), same = (cols) => JSON.stringify([...cols].sort()) === JSON.stringify([...m.key].sort());
    const backed = live && (same(live.pk) || live.unique.some((u) => same(u) && u.every((c) => live.columns.get(c)?.nullable === false)));
    if (!backed) push('row-identity', `${m.class} maps ${show(m.table)} by (${m.key.join(', ')}), which is neither its primary key nor a NOT NULL unique index`, `${m.table}:${m.class}`);
  }
  return { findings: out, notes: decl.notes ?? [], decl, catalog, show };
}
