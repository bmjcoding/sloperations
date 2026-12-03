---
eyebrow: Release Brief · doc-cards
tag: Sample Deck · Dec 2026
footer: Rendered offline with Geist and Geist Mono at 2x
theme: black
width: 1080
prefix: sample-card
---

# Repeatable document cards for posts and READMEs
meta: Output: 2160px PNG at 2x | Themes: `black`, `github-dark`, `light`

## 1. Consistent formatting without one-off CSS

`doc-cards` turns a Markdown deck into 2x PNG images with fixed typography, panel borders, and table alignment:

1. **Markdown input.** Separate cards with `---`. Each `##` heading opens a `.panel` with monospace `01` and `02` list indices and inline `code` chips.
2. **HTML fragment mode.** Pass `--html` with `<!-- card -->` separators when a card needs custom layout markup.
3. **Content-fitted capture.** Playwright captures the `.card` container directly at 2x scale, so height follows the content without manual cropping.

> Note: X allows up to four images per post. Keep cards under 1400 CSS pixels tall so feed previews stay sharp.

---

## 2. Preset themes and export targets

| Target | Preset and flags | Recommended use |
| --- | --- | --- |
| X dark feed | `--theme black` // `#000000` canvas | Audits, architecture summaries, and release notes attached to posts. |
| GitHub README | `--theme github-dark` // `#0d1117` canvas | Repository overview cards and comparison tables on GitHub dark mode. |
| LinkedIn or light mode | `--theme light` // `#fafafa` canvas | Light-mode cards with `#ffffff` panels and neutral borders. |

## 3. Standalone diagram exports

- **Transparent or padded output.** `render-diagram.mjs` captures standalone HTML or SVG diagrams as transparent PNG and SVG files or composites them onto `#000000` with outer padding.
- **Native export support.** When a page provides `Download SVG` and `Download PNG` controls inside a diagram figure, the script invokes them directly.
