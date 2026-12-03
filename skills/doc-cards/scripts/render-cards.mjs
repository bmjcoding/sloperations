#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { loadPlaywright } from "./lib/playwright.mjs";
import { escapeHtml, markdownCardToHtml, parseFrontmatter, splitCards } from "./lib/markdown.mjs";

const SKILL_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const VALID_THEMES = new Set(["black", "github-dark", "light"]);
const TALL_CARD_WARN_CSS_PX = 1400;

function printUsage() {
  console.log(`Usage: node render-cards.mjs <input.md|input.html> [options]

Options:
  --out <dir>         Output directory (default: current working directory)
  --prefix <name>     Filename prefix (default: input file basename)
  --theme <name>      black | github-dark | light (default: black)
  --width <px>        CSS card width in px (default: 1080, 2160px at 2x)
  --scale <n>         Device scale factor (default: 2)
  --eyebrow <text>    Top-left monospace eyebrow text
  --tag <text>        Top-right monospace tag text
  --footer <text>     Bottom-left monospace footer text
  --no-pagination     Omit "N / M" page counter in footer
  --html              Treat input as raw card HTML (split cards on <!-- card -->)
  --save-html         Also write compiled standalone .html files next to PNGs
  --html-only         Write compiled standalone .html files without launching Playwright
  -h, --help          Show this help
`);
}

function parseArgs(argv) {
  const opts = {
    input: null,
    out: process.cwd(),
    prefix: null,
    theme: null,
    width: null,
    scale: null,
    eyebrow: null,
    tag: null,
    footer: null,
    pagination: null,
    html: false,
    saveHtml: false,
    htmlOnly: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      printUsage();
      process.exit(0);
    } else if (a === "--out") opts.out = argv[++i];
    else if (a === "--prefix") opts.prefix = argv[++i];
    else if (a === "--theme") opts.theme = argv[++i];
    else if (a === "--width") opts.width = Number(argv[++i]);
    else if (a === "--scale") opts.scale = Number(argv[++i]);
    else if (a === "--eyebrow") opts.eyebrow = argv[++i];
    else if (a === "--tag") opts.tag = argv[++i];
    else if (a === "--footer") opts.footer = argv[++i];
    else if (a === "--no-pagination") opts.pagination = false;
    else if (a === "--html") opts.html = true;
    else if (a === "--save-html") opts.saveHtml = true;
    else if (a === "--html-only") opts.htmlOnly = true;
    else if (!a.startsWith("-") && !opts.input) opts.input = a;
    else {
      console.error(`Unknown argument: ${a}`);
      printUsage();
      process.exit(2);
    }
  }

  if (!opts.input) {
    printUsage();
    process.exit(2);
  }
  return opts;
}

function buildFontCss() {
  const geist = fs.readFileSync(path.join(SKILL_ROOT, "assets/geist-latin.woff2")).toString("base64");
  const geistMono = fs.readFileSync(path.join(SKILL_ROOT, "assets/geist-mono-latin.woff2")).toString("base64");
  return `@font-face {
  font-family: "Geist";
  src: url("data:font/woff2;base64,${geist}") format("woff2");
  font-weight: 100 900;
  font-style: normal;
}
@font-face {
  font-family: "Geist Mono";
  src: url("data:font/woff2;base64,${geistMono}") format("woff2");
  font-weight: 100 900;
  font-style: normal;
}`;
}

function wrapCardHtml({ bodyHtml, css, theme, width, eyebrow, tag, footer, pageNum, totalPages, pagination }) {
  const showEyebrow = Boolean(eyebrow || tag);
  const showFooter = Boolean(footer || (pagination && totalPages > 1));
  const eyebrowHtml = showEyebrow
    ? `<div class="eyebrow">
      <span>${escapeHtml(eyebrow || "")}</span>
      <span class="tag">${escapeHtml(tag || "")}</span>
    </div>`
    : "";
  const footerHtml = showFooter
    ? `<div class="footer">
      <span>${escapeHtml(footer || "")}</span>
      <span>${pagination && totalPages > 1 ? `${pageNum} / ${totalPages}` : ""}</span>
    </div>`
    : "";

  return `<!doctype html>
<html data-theme="${escapeHtml(theme)}">
<head>
  <meta charset="utf-8">
  <style>
${css}
.card { --card-width: ${width}px; }
  </style>
</head>
<body>
  <div class="card">
    ${eyebrowHtml}
    ${bodyHtml}
    ${footerHtml}
  </div>
</body>
</html>`;
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));
  const inputPath = path.resolve(cli.input);
  const raw = fs.readFileSync(inputPath, "utf8");
  const isHtml = cli.html || inputPath.endsWith(".html") || inputPath.endsWith(".htm");

  const parsed = parseFrontmatter(raw);
  const fm = parsed.meta;
  const cardBodies = isHtml
    ? parsed.body
        .split(/<!--\s*card\s*-->/i)
        .map((s) => s.trim())
        .filter(Boolean)
    : splitCards(parsed.body).map((md) => markdownCardToHtml(md));

  if (cardBodies.length === 0) {
    console.error("No cards found in input.");
    process.exit(1);
  }

  const theme = cli.theme ?? fm.theme ?? "black";
  if (!VALID_THEMES.has(theme)) {
    console.error(`Invalid theme "${theme}". Use: black | github-dark | light`);
    process.exit(2);
  }

  const width = Number(cli.width ?? fm.width ?? 1080);
  const scale = Number(cli.scale ?? fm.scale ?? 2);
  const prefix = cli.prefix ?? fm.prefix ?? path.basename(inputPath, path.extname(inputPath));
  const eyebrow = cli.eyebrow ?? fm.eyebrow ?? "";
  const tag = cli.tag ?? fm.tag ?? "";
  const footer = cli.footer ?? fm.footer ?? "";
  const pagination = cli.pagination !== null ? cli.pagination : fm.pagination !== false;

  const baseCss = fs.readFileSync(path.join(SKILL_ROOT, "templates/cards.css"), "utf8");
  const css = `${buildFontCss()}\n${baseCss}`;

  const outDir = path.resolve(cli.out);
  fs.mkdirSync(outDir, { recursive: true });

  const warnings = [];
  if (cardBodies.length > 4) {
    warnings.push(`Deck has ${cardBodies.length} cards (X allows at most 4 images per post).`);
  }

  const compiled = cardBodies.map((bodyHtml, i) => {
    const pageNum = i + 1;
    const stem = cardBodies.length === 1 ? prefix : `${prefix}-${pageNum}`;
    const html = wrapCardHtml({
      bodyHtml,
      css,
      theme,
      width,
      eyebrow,
      tag,
      footer,
      pageNum,
      totalPages: cardBodies.length,
      pagination,
    });
    return { stem, html };
  });

  if (cli.htmlOnly) {
    for (const item of compiled) {
      const htmlPath = path.join(outDir, `${item.stem}.html`);
      fs.writeFileSync(htmlPath, item.html, "utf8");
      console.log(`${path.basename(htmlPath)}  -> ${htmlPath}`);
    }
    for (const w of warnings) console.warn(`warning: ${w}`);
    return;
  }

  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width, height: 800 },
    deviceScaleFactor: scale,
  });

  try {
    for (const item of compiled) {
      const pngPath = path.join(outDir, `${item.stem}.png`);
      if (cli.saveHtml) {
        fs.writeFileSync(path.join(outDir, `${item.stem}.html`), item.html, "utf8");
      }

      const page = await context.newPage();
      await page.setContent(item.html, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      const card = page.locator(".card");
      await card.screenshot({ path: pngPath });
      const box = await card.boundingBox();
      await page.close();

      const pxW = Math.round(box.width * scale);
      const pxH = Math.round(box.height * scale);
      console.log(`${path.basename(pngPath)}  ${pxW}x${pxH}  (${Math.round(box.width)}x${Math.round(box.height)} CSS px)  -> ${pngPath}`);
      if (box.height > TALL_CARD_WARN_CSS_PX) {
        warnings.push(
          `${path.basename(pngPath)} is ${Math.round(box.height)} CSS px tall (>${TALL_CARD_WARN_CSS_PX}px); consider splitting for sharper feed readability.`
        );
      }
    }
  } finally {
    await browser.close();
  }

  for (const w of warnings) {
    console.warn(`warning: ${w}`);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
