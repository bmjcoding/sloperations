import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  escapeHtml,
  markdownCardToHtml,
  parseFrontmatter,
  splitCards,
} from "../../../skills/doc-cards/scripts/lib/markdown.mjs";

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const SKILL_DIR = path.join(REPO_ROOT, "skills/doc-cards");
const RENDER_CARDS = path.join(SKILL_DIR, "scripts/render-cards.mjs");
const SAMPLE_DECK = path.join(SKILL_DIR, "examples/sample-deck.md");

test("bundled Geist fonts exist and have valid WOFF2 signatures", () => {
  for (const name of ["geist-latin.woff2", "geist-mono-latin.woff2"]) {
    const buf = fs.readFileSync(path.join(SKILL_DIR, "assets", name));
    assert.equal(buf.subarray(0, 4).toString("ascii"), "wOF2", `${name} must be a WOFF2 file`);
    assert.ok(buf.length > 10_000, `${name} should contain glyph data`);
  }
});

test("parseFrontmatter extracts strings and booleans and leaves body intact", () => {
  const src = `---\neyebrow: Audit\npagination: false\nwidth: 1200\n---\n# Title\n`;
  const { meta, body } = parseFrontmatter(src);
  assert.equal(meta.eyebrow, "Audit");
  assert.equal(meta.pagination, false);
  assert.equal(meta.width, "1200");
  assert.equal(body, "# Title\n");
});

test("splitCards splits on standalone rules while preserving rules inside code fences", () => {
  const md = [
    "# Card 1",
    "```markdown",
    "---",
    "inside fence",
    "```",
    "---",
    "# Card 2",
  ].join("\n");
  const cards = splitCards(md);
  assert.equal(cards.length, 2);
  assert.match(cards[0], /inside fence/);
  assert.equal(cards[1], "# Card 2");
});

test("markdownCardToHtml renders panels, numbered lists, notes, timeline tables, and escapes HTML", () => {
  const card = [
    "# Title with <script> & `<code>`",
    "meta: Mode: Read-only | Build: `v1`",
    "",
    "## 1. Findings",
    "1. **First.** Checked `a < b`.",
    "2. **Second.** Verified *clean* output.",
    "",
    "> Note: Keep cards under four images.",
    "",
    "## 2. Timeline",
    "| Date | Artifact | Finding |",
    "| --- | --- | --- |",
    "| Oct 16 | `48249ec` // initial | Verified the complete initial strip ruleset and zero-egress smoke boot cleanly. |",
  ].join("\n");

  const html = markdownCardToHtml(card);
  assert.match(html, /<h1>Title with &lt;script&gt; &amp; <code>&lt;code&gt;<\/code><\/h1>/);
  assert.match(html, /<div class="meta-row"><span><strong>Mode:<\/strong> Read-only<\/span>/);
  assert.match(html, /<span class="num">01<\/span>/);
  assert.match(html, /<div class="note">Note: Keep cards under four images\.<\/div>/);
  assert.match(html, /<div class="panel panel-table">/);
  assert.match(html, /<td class="col-ref"><code>48249ec<\/code><span class="sub">initial<\/span><\/td>/);
});

test("escapeHtml encodes angle brackets, ampersands, and double quotes", () => {
  assert.equal(escapeHtml(`<a href="x">&`), `&lt;a href=&quot;x&quot;&gt;&amp;`);
});

test("render-cards.mjs --html-only compiles sample-deck.md into two themed standalone HTML files", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "doc-cards-test-"));
  try {
    const out = execFileSync(
      process.execPath,
      [RENDER_CARDS, SAMPLE_DECK, "--out", tmp, "--theme", "github-dark", "--html-only"],
      { encoding: "utf8" }
    );
    assert.match(out, /sample-card-1\.html/);
    assert.match(out, /sample-card-2\.html/);

    const card1 = fs.readFileSync(path.join(tmp, "sample-card-1.html"), "utf8");
    const card2 = fs.readFileSync(path.join(tmp, "sample-card-2.html"), "utf8");
    assert.match(card1, /<html data-theme="github-dark">/);
    assert.match(card1, /data:font\/woff2;base64,/);
    assert.match(card1, /1 \/ 2/);
    assert.match(card2, /2 \/ 2/);
    assert.match(card2, /panel-table/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("render-cards.mjs --html --html-only splits raw HTML fragments on <!-- card -->", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "doc-cards-html-"));
  try {
    const input = path.join(tmp, "deck.html");
    fs.writeFileSync(
      input,
      `---\neyebrow: Custom\n---\n<div class="panel"><h2>One</h2></div>\n<!-- card -->\n<div class="panel"><h2>Two</h2></div>\n`
    );
    execFileSync(process.execPath, [RENDER_CARDS, input, "--out", tmp, "--html", "--html-only"], {
      encoding: "utf8",
    });
    const f1 = fs.readFileSync(path.join(tmp, "deck-1.html"), "utf8");
    const f2 = fs.readFileSync(path.join(tmp, "deck-2.html"), "utf8");
    assert.match(f1, /<h2>One<\/h2>/);
    assert.match(f2, /<h2>Two<\/h2>/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("render-cards.mjs rejects unknown themes with exit code 2", () => {
  assert.throws(
    () => execFileSync(process.execPath, [RENDER_CARDS, SAMPLE_DECK, "--theme", "neon", "--html-only"], { stdio: "pipe" }),
    (err) => err.status === 2
  );
});
