// Check 5: tree shape, as data from [files] in cleanup.toml. No parser and no code per ecosystem: uv-only, pnpm or Bun,
// Dockerfiles and env files are lists in the template.
// A glob with no "/" matches a file name anywhere; a leading "/" anchors it at the repository root.
//   forbid  = [glob, "!glob", ...]      a matching file is a finding, unless a "!" glob also matches it
//   need    = [[glob, name], ...]       each matching file needs `name` in its folder or an ancestor folder
//   require = [[glob, regex], ...]      each matching file has a line matching regex
//   deny    = [[glob, regex], ...]      no line of a matching file matches regex
// Regexes match one logical line (a trailing backslash continues it), case-insensitively.
import path from 'node:path';
import { globRe, norm, SCAN_SKIP, Usage } from './base.mjs';

const compile = (re, where) => { try { return new RegExp(re, 'i'); } catch (e) { throw new Usage(`cleanup.toml: [files] ${where}: bad regex ${re}: ${e.message}`); } };
function logical(text) { // [line number, logical line] with backslash continuations joined
  const out = [], lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const start = i + 1; let l = lines[i];
    while (/\\\s*$/.test(l) && i + 1 < lines.length) l = l.replace(/\\\s*$/, ' ') + lines[++i];
    out.push([start, l]);
  }
  return out;
}
export function checkFiles(tree, cfg) {
  const { forbid, need, require, deny } = cfg.files, out = [];
  const files = tree.files.filter((f) => !tree.skip(f) && !f.split('/').some((s) => SCAN_SKIP.has(s)));
  const match = (glob) => { const re = globRe(glob.replace(/^\//, '')), base = !glob.includes('/'); return files.filter((f) => re.test(f) || (base && re.test(path.posix.basename(f)))); };
  const allowed = new Set(forbid.filter((g) => g.startsWith('!')).flatMap((g) => match(g.slice(1))));
  const push = (rule, f, line, message, fp) => out.push({ rule: `files/${rule}`, path: f, line, message, fp: norm(fp), severity: 'error' });
  for (const g of forbid.filter((x) => !x.startsWith('!'))) for (const f of match(g)) if (!allowed.has(f)) push('forbidden', f, 0, `${f} is not allowed here ([files] forbid ${g})`, g);
  for (const [g, name] of need) for (const f of match(g)) {
    let found = false;
    for (let d = path.posix.dirname(f); ; d = path.posix.dirname(d)) { if (tree.exists(path.posix.join(d, name))) { found = true; break; } if (d === '.') break; }
    if (!found) push('missing', f, 0, `${f} needs ${name} beside it or in a folder above it`, `${g} -> ${name}`);
  }
  for (const [g, re] of require) { const rx = compile(re, 'require'); for (const f of match(g)) if (!logical(tree.read(f)).some(([, l]) => rx.test(l))) push('required-line', f, 0, `${f} has no line matching /${re}/`, re); }
  for (const [g, re] of deny) { const rx = compile(re, 'deny'); for (const f of match(g)) for (const [n, l] of logical(tree.read(f))) if (rx.test(l)) push('denied-line', f, n, `${f}:${n} matches /${re}/: ${l.trim().slice(0, 120)}`, `${re} :: ${l}`); }
  return out;
}
