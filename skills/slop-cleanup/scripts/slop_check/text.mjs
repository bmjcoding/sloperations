// Check 1: docs and comments.
import path from 'node:path';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmTableFromMarkdown } from 'mdast-util-gfm-table';
import { gfmTable } from 'micromark-extension-gfm-table';
import { blankTrackers, clip, matcher, norm } from './base.mjs';

// ---------- check 1: docs and comments (refs, history, markers, suppressions) ----------
// "used to" after a form of "be" (negated, contracted, or with an adverb) means "is used for", not history.
const BE_USED = String.raw`(?:(?:is|are|was|were|be|been|being)(?:\s+(?:therefore|thus|also|only|still|never|\w+ly))?(?:\s+not)?|(?:is|are|was|were)n['’]t)`;
const TIER1 = [
  [/\bpreviously\b[^.!?]*(?:\bnow\b|[.!?]\s+now\b)/gi, 'narrates a change ("previously ... now")'],
  [new RegExp(String.raw`(?<!\b${BE_USED}\s+)\bused to\s+[a-z]+`, 'gi'), 'narrates past behavior ("used to ...")'],
];
// Not listed: the passive "was removed", usually a product fact ("a member was removed from the room"); 83% not useful in run 1.
const TIER2 = /\b(?:no longer|deprecated|replaced by|as before|(?:round|lane|wave) \d+|R\d+-[A-Z]|(?:has|have|had) been (?:renamed|replaced|removed|deleted|dropped|moved|rewritten))\b/gi;
const VERSION_HEADING = /^\[?v?\d+\.\d+(?:\.\d+)?\]?(?:\s*[-–(].*)?$/i;
const HISTORY_NAME = /^(?:version history|history|change ?log|changes|what'?s new|release notes)$/i;
const ENTRY = /^\[?(?:v?\d+\.\d+(?:\.\d+)?|\d{4}-\d{2}-\d{2})\b/i; // a version or date that opens a heading or an entry
// A named history heading counts only when version or date subheadings or entries follow it in its section.
function historySections(root) {
  const hit = new Set(), kids = root.children ?? [];
  kids.forEach((h, i) => {
    if (h.type !== 'heading' || !HISTORY_NAME.test(blockText(h).text.trim())) return;
    for (const n of kids.slice(i + 1)) {
      if (n.type === 'heading' && n.depth <= h.depth) break;
      const items = n.type === 'list' ? n.children : [n];
      if (items.some((x) => ENTRY.test(blockText(x).text.trim()))) { hit.add(h); break; }
    }
  });
  return hit;
}
const PATHLIKE = /(?:^|[\s([`'"])((?:\.{1,2}\/)?[\w@.-]+(?:\/[\w@.-]+)+\.[A-Za-z]\w{0,5})(?=$|[\s)\]`'",;:#]|\.(?:\s|$))/g;
const sentenceAt = (text, i, j) => {
  const s = Math.max(...['.', '!', '?'].map((c) => text.lastIndexOf(c, i - 1))) + 1, e = text.slice(j).search(/[.!?](?:\s|$)/);
  return norm(text.slice(s, e < 0 ? text.length : j + e + 1));
};
function historyHits(text, lineAt, push, tier1Severity, where) {
  for (const [re, why] of TIER1) for (const m of text.matchAll(re)) push('history', lineAt(m.index), `${where} ${why}`, sentenceAt(text, m.index, m.index + m[0].length), tier1Severity);
  for (const m of text.matchAll(TIER2)) push('history-ambiguous', lineAt(m.index), `${where} may narrate history ("${m[0]}"); confirm it states current behavior`, sentenceAt(text, m.index, m.index + m[0].length), 'warning');
}
function markerHits(text, lineAt, push, cfg) {
  const tracker = new RegExp(cfg.comments.tracker);
  for (const m of text.matchAll(/\b(TODO|FIXME)\b/g)) { // each marker needs its own tracker, in its parentheses or its clause
    if (!tracker.test(text.slice(m.index + m[0].length).split(/[.!?](?:\s|$)|\n|\b(?:TODO|FIXME)\b/)[0])) push('markers', lineAt(m.index), `${m[1]} without a tracker reference`, sentenceAt(text, m.index, m.index), cfg.comments.markers);
  }
}
function refCandidate(raw) {
  const p = raw.replace(/#.*$/, '').replace(/(?::\d+)+$/, '');
  if (!p || /^[a-z][\w+.-]*:/i.test(p) || /[*<>{}$\s~=]/.test(p) || p.startsWith('@')) return null;
  return /^[^/.][^/]*\.[a-z]{2,}\//i.test(p) && !/\.(?:[cm]?[jt]sx?|py|md|json|toml|ya?ml|sql|css|html|sh)\//i.test(p) ? null : p; // a host name, not a path
}
const allowed = (tree, cfg, p) => { const q = p.replace(/^\.?\//, ''); return cfg.docs.external_prefixes.some((x) => q.startsWith(x)) || tree.skip(q); };
function strictRef(tree, cfg, from, p) { // link targets: relative to the document, or the root for "/"
  if (allowed(tree, cfg, p)) return true;
  const target = p.startsWith('/') ? p.slice(1) : path.posix.join(path.posix.dirname(from), p);
  return tree.exists(target) || tree.skip(path.posix.normalize(target));
}
function looseRef(tree, cfg, from, p, tail = true) { // prose and comments: the folder, its ancestors, the root, or (unless tail is false) a tail of some path
  if (allowed(tree, cfg, p)) return true;
  if (/^\.{1,2}\//.test(p) || p.startsWith('/')) return strictRef(tree, cfg, from, p);
  for (let d = path.posix.dirname(from); ; d = path.posix.dirname(d)) { if (tree.exists(path.posix.join(d, p))) return true; if (d === '.' || d === '/') break; }
  return tail && tree.endsWith(p);
}
// A link target is explicit: any local target counts, spaces and encoded characters included.
const linkTarget = (u) => { const p = u.replace(/[?#].*$/, ''); return !p || /^[a-z][\w+.-]*:/i.test(p) || p.startsWith('//') ? null : p; };
const decode = (u) => { try { return decodeURI(u); } catch { return u; } };
// A backticked token is a path when it is explicitly relative, or path-shaped with a first segment that exists at the
// root, beside the citing file or in one of its folders (so branch prefixes, example names and other repositories' files are not).
function codeSpanPath(p, tree, from) {
  if (/^\.{1,2}\//.test(p)) return true;
  if (!p.includes('/') || !(/\.[A-Za-z]\w{0,5}$|\/$/.test(p) || p.match(/\//g).length >= 2 || /^[A-Z]/.test(p.split('/').at(-1)))) return false;
  const first = p.split('/')[0];
  for (let d = path.posix.dirname(from); ; d = path.posix.dirname(d)) { if (tree.exists(path.posix.join(d, first))) return true; if (d === '.' || d === '/') return false; }
}
function blockText(node) {
  let text = ''; const marks = [];
  const add = (t, line, sep) => { if (sep) text += ' '; marks.push([text.length, line]); text += t; };
  const visit = (n) => {
    if (n.type === 'text') n.value.split('\n').forEach((t, i) => add(t, n.position.start.line + i, i > 0));
    else if (/^(?:inlineCode|html|break|image)$/.test(n.type)) add(' ', n.position.start.line);
    else (n.children ?? []).forEach(visit);
  };
  visit(node);
  return { text: text.replace(/"[^"]*"|“[^”]*”/g, (m) => ' '.repeat(m.length)), lineAt: (i) => marks.findLast(([o]) => o <= i)?.[1] ?? node.position.start.line };
}
export function checkDocs(tree, cfg) {
  const out = [], exclude = matcher(cfg.docs.history_exclude);
  for (const f of tree.docs) {
    const push = (rule, line, message, fp, severity) => out.push({ rule: `docs/${rule}`, path: f, line, message, fp: norm(fp), severity });
    const visit = (n, quote, inLink) => {
      const line = n.position?.start.line ?? 0;
      if (n.type === 'code' || n.type === 'html') return;
      if (/^(?:link|definition|image)$/.test(n.type)) { const p = linkTarget(decode(n.url)); if (p && !strictRef(tree, cfg, f, p)) push('refs', line, `link target ${p} does not exist`, p, 'error'); }
      if (n.type === 'text') {
        for (const m of n.value.matchAll(/\[([^\]\n]+)\]\[([^\]\n]*)\]/g)) if (!(m[2] || m[1]).startsWith('^')) push('refs', line, `reference link [${m[2] || m[1]}] has no definition`, m[0], 'error');
        for (const m of n.value.matchAll(PATHLIKE)) { const p = refCandidate(m[1]); if (p && !looseRef(tree, cfg, f, p)) push('refs', line, `path ${p} does not exist`, p, 'error'); }
      }
      if (n.type === 'inlineCode' && !inLink) { // link text is not a path; its target is
        const p = refCandidate(n.value);
        if (p && !p.startsWith('/') && codeSpanPath(p, tree, f) && !looseRef(tree, cfg, f, p, false)) push('refs', line, `path ${p} does not exist`, p, 'error');
      }
      if (/^(?:paragraph|heading|tableCell)$/.test(n.type) && !quote) {
        const { text, lineAt } = blockText(n);
        if (n.type === 'heading' && (VERSION_HEADING.test(text.trim()) || sections.has(n)) && !exclude(f)) push('history', line, 'version-history heading in a reference doc', text, 'error');
        markerHits(text, lineAt, push, cfg);
        if (!exclude(f)) historyHits(blankTrackers(text), lineAt, push, 'error', 'reference doc');
      }
      for (const c of n.children ?? []) visit(c, quote || n.type === 'blockquote', inLink || n.type === 'link');
    };
    const doc = fromMarkdown(tree.read(f), { extensions: [gfmTable()], mdastExtensions: [gfmTableFromMarkdown()] }), sections = historySections(doc);
    visit(doc, false, false);
  }
  return out;
}
// Inline suppressions by directive grammar, per language; each entry says whether it gives a reason or codes.
function directives(text, isPy) {
  const out = [];
  if (isPy) {
    for (const seg of text.split('#').map((s) => s.trim())) {
      let m;
      if ((m = seg.match(/^noqa\b(\s*:\s*[A-Z]+\d+)?/i))) out.push(Boolean(m[1]));
      else if ((m = seg.match(/^type:\s*ignore\b(\[[^\]]+\])?/))) out.push(Boolean(m[1]));
      else if ((m = seg.match(/^pyright:\s*(.+)$/))) { // options are comma-separated; "strict" alone suppresses nothing
        const opts = m[1].split(',').map((o) => o.trim()).filter((o) => o && o !== 'strict');
        if (opts.length) out.push(opts.every((o) => /^ignore\[[^\]]+\]|^report\w+\s*=/.test(o)));
      }
      else if ((m = seg.match(/^ruff:\s*noqa\b(\s*:\s*\S+)?/))) out.push(Boolean(m[1]));
      else if ((m = seg.match(/^(?:hadolint\s+ignore|shellcheck\s+disable)\s*=\s*(\S*)/))) out.push(Boolean(m[1]));
      else if (/\bgitleaks:allow\b/.test(seg)) out.push(/\s--\s*\S/.test(seg));
    }
    return out;
  }
  const lines = text.split('\n').map((l) => l.replace(/^\s*(?:\*|\/+)?\s*/, '').trim()), t = lines.join('\n').trim();
  let m;
  if ((m = t.match(/^(?:eslint|oxlint)-disable(?:-next-line|-line)?\b(.*)$/s))) out.push(/\s--\s*\S/.test(m[1]));
  else if (/^eslint\s+["']?[@\w/-]+["']?\s*:/.test(t)) out.push(/\s--\s*\S/.test(t));
  else for (const l of lines) if ((m = l.match(/^@ts-(?:ignore|expect-error|nocheck)\b(.*)$/))) out.push(/\S/.test(m[1].replace(/^[\s:–—-]+/, ''))); // TypeScript reads any line
  return out;
}
// Shell scripts and Dockerfiles: only their # suppression directives (hadolint, shellcheck, gitleaks), bound to the next line.
const HASH_FILE = /\.(?:sh|bash)$|(?:^|\/)(?:Dockerfile[^/]*|[^/]+\.Dockerfile)$/;
function hashSuppressions(tree, push) {
  for (const f of tree.files.filter((x) => HASH_FILE.test(x) && !tree.skip(x))) {
    const lines = tree.read(f).split('\n');
    lines.forEach((l, i) => {
      const c = l.match(/(?:^|\s)#\s*(.*)$/)?.[1];
      if (!c || !/\b(?:hadolint|shellcheck|gitleaks)\b/.test(c)) return;
      const next = /^\s*#/.test(l) ? (lines.slice(i + 1).find((x) => x.trim() && !/^\s*#/.test(x)) ?? '') : l;
      for (const explained of directives(`# ${c}`, true)) {
        const fp = `${norm(c)} :: ${norm(next)}`;
        push(f, 'suppression', i + 1, `inline suppression: ${clip(c)}`, fp);
        if (!explained) push(f, 'unexplained-suppression', i + 1, 'suppression gives no reason or rule codes', fp);
      }
    });
  }
}
export function checkComments(tree, cfg, parsed) {
  const out = [];
  hashSuppressions(tree, (f, rule, line, message, fp) => out.push({ rule: `comments/${rule}`, path: f, line, message, fp, severity: 'error' }));
  for (const [f, view] of parsed) {
    const lines = view.src.split('\n'), isPy = f.endsWith('.py');
    const push = (rule, line, message, fp, severity) => out.push({ rule: `comments/${rule}`, path: f, line, message, fp: norm(fp), severity });
    for (const c of view.comments) {
      const lineAt = (idx) => c.line + (c.text.slice(0, idx).match(/\n/g)?.length ?? 0);
      for (const m of c.text.matchAll(PATHLIKE)) { const p = refCandidate(m[1]); if (p && !looseRef(tree, cfg, f, p)) push('refs', lineAt(m.index), `comment names ${p}, which does not exist`, p, 'error'); }
      historyHits(blankTrackers(c.text), lineAt, push, 'error', 'comment');
      markerHits(c.text, lineAt, push, cfg);
      if (c.kind === 'docstring') continue;
      const next = lines.slice(c.endLine ?? c.line).find((l) => l.trim()) ?? '';
      const fp = `${view.symbolAt(c.line)} :: ${norm(c.text)} :: ${norm(c.own ? next : lines[c.line - 1])}`; // binds to the code it silences
      for (const explained of directives(c.text, isPy)) {
        push('suppression', c.line, `inline suppression: ${clip(c.text)}`, fp, 'error');
        if (!explained) push('unexplained-suppression', c.line, 'suppression gives no reason or rule codes', fp, 'error');
      }
    }
  }
  return out;
}
