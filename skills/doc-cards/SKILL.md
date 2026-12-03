---
name: doc-cards
description: Render multi-card PNG decks from Markdown or HTML fragments for posts and READMEs, and export standalone HTML or SVG diagrams to transparent or solid-background PNG and SVG files. Use when the deliverable is static image cards or diagram exports rather than an interactive web page.
license: MIT. LICENSE has complete terms
---

# Doc cards

Render offline 2x PNG decks from Markdown or HTML fragments using bundled Geist and Geist Mono fonts, fixed typography, and preset themes. Use this skill instead of writing one-off HTML, CSS, and Playwright capture scripts for each post or README visual.

## Render Markdown or HTML decks

Run `scripts/render-cards.mjs` relative to this skill directory:

```sh
node <skill-dir>/scripts/render-cards.mjs deck.md --out ./out --theme black
```

### Markdown deck format

Put optional frontmatter at the top of the file and separate cards with standalone `---` lines:

```markdown
---
eyebrow: Release Audit · service-name
tag: Read-Only Verification · Dec 2026
footer: Audited from local Git history and signatures
theme: black
width: 1080
prefix: audit
---

# Card title with `inline-code`
meta: Date: Dec 1, 2026 | Mode: Read-only verification

## 1. Section heading

Introductory paragraph before a numbered list.

1. **First item.** Renders with a monospace `01` index.
2. **Second item.** Inline `code` renders inside a monospace chip.

> Note: Blockquotes render as standalone `.note` callouts outside the panel.

---

## 2. Timeline or comparison table

| Date | Artifact | Finding |
| --- | --- | --- |
| Oct 16 | `48249ec` // initial tag | Three-column tables size the first two columns for short keys and references. Use ` // ` to add a muted subtitle line. |
```

Each `##` heading starts a top-lit `.panel` block. When a `##` section holds only a table, the heading renders above a compact `.panel.panel-table` container.

### Card options

| Flag | Default | Purpose |
| --- | --- | --- |
| `--out <dir>` | `.` | Output directory for rendered files |
| `--prefix <name>` | input basename | Writes `<prefix>-1.png`, `<prefix>-2.png`, or `<prefix>.png` for one card |
| `--theme <name>` | `black` | `black` (`#000000`), `github-dark` (`#0d1117`), or `light` (`#fafafa`) |
| `--width <px>` | `1080` | CSS card width (`1080` produces `2160px` wide PNGs at 2x scale) |
| `--scale <n>` | `2` | Device scale factor |
| `--eyebrow`, `--tag`, `--footer` | frontmatter | Override the monospace header and footer text |
| `--no-pagination` | off | Omit the `N / M` page counter in the footer |
| `--html` | off | Treat the input as raw card HTML fragments separated by `<!-- card -->` |
| `--save-html` | off | Write the compiled standalone `.html` file next to each PNG |
| `--html-only` | off | Write compiled standalone `.html` files without launching Playwright |

See `examples/sample-deck.md` for a two-card sample deck.

## Export standalone HTML or SVG diagrams

Run `scripts/render-diagram.mjs` to capture `<figure class="diagram">` or `<svg>` elements from a standalone HTML page into transparent or solid-background PNG and SVG files:

```sh
node <skill-dir>/scripts/render-diagram.mjs diagram.html --out ./out --bg transparent --theme dark --format both
node <skill-dir>/scripts/render-diagram.mjs diagram.html --out ./out --bg black --theme dark --pad 48 --format png
```

If a page exposes native `Download SVG` and `Download PNG` controls inside a diagram figure, the script triggers them directly so native vector text and transparent cutouts stay intact. Otherwise it screenshots the drawing container or root SVG and composites onto `--bg` with `--pad` when a solid canvas is requested. To compose a `.json` spec before capture, pass `--composer <module.mjs>` or set `DOC_CARDS_DIAGRAM_COMPOSER` to a module exporting `compose(bodyHtml)`.

### Diagram options

| Flag | Default | Purpose |
| --- | --- | --- |
| `--out <dir>` | `.` | Output directory |
| `--prefix <name>` | empty | Optional filename prefix |
| `--theme <name>` | `dark` | `dark` or `light` color scheme |
| `--bg <name>` | `transparent` | `transparent`, `black`, `github-dark`, `light`, or `surface` |
| `--format <fmt>` | `png` | `png`, `svg`, or `both` |
| `--pad <px>` | `48` | Outer padding in CSS pixels when compositing onto a solid `--bg` |
| `--width <px>` | `1400` | Viewport width in CSS pixels |
| `--scale <n>` | `2` | PNG scale factor |
| `--composer <path>` | unset | Optional ESM module exporting `compose(bodyHtml)` for `.json` specs |

## Guardrails

1. Keep X attachments to four cards per post. `render-cards.mjs` prints a warning when a deck has more than four cards.
2. Split tall cards instead of shrinking fonts. `render-cards.mjs` prints a warning when any card exceeds `1400` CSS pixels in height (`2800px` at 2x).
3. Inspect every rendered PNG before handing files to the user to catch clipped text, awkward code wraps, or cramped table columns.
4. Resolve Playwright cleanly. The scripts check `DOC_CARDS_PLAYWRIGHT`, local `node_modules`, and global Node paths. To install Playwright inside this skill folder, run `cd <skill-dir> && npm install`.
