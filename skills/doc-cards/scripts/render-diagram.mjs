#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlaywright } from "./lib/playwright.mjs";

const BG_HEX = {
  transparent: null,
  surface: null,
  black: "#000000",
  "github-dark": "#0d1117",
  light: "#fafafa",
};

function printUsage() {
  console.log(`Usage: node render-diagram.mjs <page.html|spec.json> [options]

Exports <figure class="diagram"> or standalone <svg> elements to transparent or
solid-background PNG and SVG files.

Options:
  --out <dir>         Output directory (default: current working directory)
  --prefix <name>     Optional filename prefix
  --theme <name>      dark | light (default: dark)
  --bg <name>         transparent | black | github-dark | light | surface (default: transparent)
  --format <fmt>      png | svg | both (default: png)
  --pad <px>          Outer padding in CSS px when compositing onto a solid --bg (default: 48)
  --width <px>        Viewport width for layout in CSS px (default: 1400)
  --scale <n>         PNG scale factor (default: 2)
  --composer <path>   Optional ESM module exporting compose(bodyHtml) for .json specs
  -h, --help          Show this help

Environment:
  DOC_CARDS_DIAGRAM_COMPOSER  Path to an ESM module exporting compose(bodyHtml)
  DOC_CARDS_PLAYWRIGHT        Path to playwright/index.mjs
`);
}

function parseArgs(argv) {
  const opts = {
    input: null,
    out: process.cwd(),
    prefix: "",
    theme: "dark",
    bg: "transparent",
    format: "png",
    pad: 48,
    width: 1400,
    scale: 2,
    composer: process.env.DOC_CARDS_DIAGRAM_COMPOSER || "",
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      printUsage();
      process.exit(0);
    } else if (a === "--out") opts.out = argv[++i];
    else if (a === "--prefix") opts.prefix = argv[++i];
    else if (a === "--theme") opts.theme = argv[++i];
    else if (a === "--bg") opts.bg = argv[++i];
    else if (a === "--format") opts.format = argv[++i];
    else if (a === "--pad") opts.pad = Number(argv[++i]);
    else if (a === "--width") opts.width = Number(argv[++i]);
    else if (a === "--scale") opts.scale = Number(argv[++i]);
    else if (a === "--composer") opts.composer = argv[++i];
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
  if (!["dark", "light"].includes(opts.theme)) {
    console.error(`Invalid --theme "${opts.theme}". Use: dark | light`);
    process.exit(2);
  }
  if (!(opts.bg in BG_HEX)) {
    console.error(`Invalid --bg "${opts.bg}". Use: transparent | black | github-dark | light | surface`);
    process.exit(2);
  }
  if (!["png", "svg", "both"].includes(opts.format)) {
    console.error(`Invalid --format "${opts.format}". Use: png | svg | both`);
    process.exit(2);
  }
  return opts;
}

async function loadComposer(composerPath) {
  if (!composerPath) {
    throw new Error(
      "JSON diagram specs require a composer module. Pass --composer <module.mjs> or set DOC_CARDS_DIAGRAM_COMPOSER."
    );
  }
  const resolved = path.resolve(composerPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Composer module not found: ${resolved}`);
  }
  const mod = await import(pathToFileURL(resolved).href);
  if (typeof mod.compose !== "function") {
    throw new Error(`Composer module does not export compose(bodyHtml): ${resolved}`);
  }
  return mod.compose;
}

async function compositePngOnCanvas(page, pngBuffer, bgHex, padPx) {
  const b64 = pngBuffer.toString("base64");
  const outB64 = await page.evaluate(
    async ({ src, bg, pad }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${src}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth + pad * 2;
      canvas.height = img.naturalHeight + pad * 2;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, pad, pad);
      return canvas.toDataURL("image/png").split(",")[1];
    },
    { src: b64, bg: bgHex, pad: padPx }
  );
  return Buffer.from(outB64, "base64");
}

function addSvgBackground(svgText, bgHex, padCss) {
  const vbMatch = svgText.match(/viewBox="([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)"/);
  if (!vbMatch) return svgText;
  const [, x0, y0, w, h] = vbMatch.map(Number);
  const nx = x0 - padCss;
  const ny = y0 - padCss;
  const nw = w + padCss * 2;
  const nh = h + padCss * 2;
  return svgText
    .replace(/viewBox="[^"]+"/, `viewBox="${nx} ${ny} ${nw} ${nh}"`)
    .replace(/width="[\d.]+"/, `width="${nw}"`)
    .replace(/height="[\d.]+"/, `height="${nh}"`)
    .replace(
      /(<svg[^>]*>)/,
      `$1<rect x="${nx}" y="${ny}" width="${nw}" height="${nh}" fill="${bgHex}"/>`
    );
}

async function readDownloadBuffer(download) {
  const filePath = await download.path();
  return fs.readFileSync(filePath);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const inputPath = path.resolve(opts.input);
  const outDir = path.resolve(opts.out);
  fs.mkdirSync(outDir, { recursive: true });

  const exportBg = opts.bg === "surface" ? "surface" : "transparent";
  const defaultStem = path.basename(inputPath, path.extname(inputPath));
  let html;

  if (inputPath.endsWith(".json")) {
    const rawSpec = JSON.parse(fs.readFileSync(inputPath, "utf8"));
    const specs = Array.isArray(rawSpec) ? rawSpec : [rawSpec];
    const compose = await loadComposer(opts.composer);

    const figures = specs
      .map((item, idx) => {
        const id = item.id || (specs.length === 1 ? defaultStem : `${defaultStem}-${idx + 1}`);
        const spec = { ...item };
        delete spec.id;
        spec.export = { background: exportBg, theme: opts.theme };
        const json = JSON.stringify(spec).replaceAll("<", "\\u003c");
        return `<figure class="diagram" id="${id}"><script type="application/json" data-diagram>${json}</script></figure>`;
      })
      .join("\n");

    const composed = compose(`<title>${defaultStem}</title><main style="max-width:none;padding:24px">${figures}</main>`);
    html = composed.html;
  } else if (inputPath.endsWith(".svg")) {
    const svg = fs.readFileSync(inputPath, "utf8");
    html = `<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`;
  } else {
    html = fs.readFileSync(inputPath, "utf8");
  }

  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: opts.width, height: 1200 },
    deviceScaleFactor: opts.scale,
    colorScheme: opts.theme,
    reducedMotion: "reduce",
    acceptDownloads: true,
  });

  try {
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "warning" || msg.type() === "error") {
        console.warn(msg.text());
      }
    });
    await page.setContent(html, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);

    const figureTargets = await page.locator("figure.diagram").all();
    const targets = figureTargets.length > 0 ? figureTargets : await page.locator("svg").all();
    if (targets.length === 0) {
      throw new Error('No <figure class="diagram"> or <svg> elements found.');
    }

    const solidHex = BG_HEX[opts.bg];
    const wantSvg = opts.format === "svg" || opts.format === "both";
    const wantPng = opts.format === "png" || opts.format === "both";

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const id = (await target.getAttribute("id")) || (targets.length === 1 ? defaultStem : `${defaultStem}-${i + 1}`);
      const stem = opts.prefix ? `${opts.prefix}${id}` : id;

      const svgBtn = target.getByRole("button", { name: /^Download SVG/ });
      const pngBtn = target.getByRole("button", { name: /^Download PNG/ });
      const hasNativeExport = (await svgBtn.count()) > 0 && (await pngBtn.count()) > 0;

      if (hasNativeExport) {
        if (wantSvg) {
          const [dl] = await Promise.all([page.waitForEvent("download"), svgBtn.click()]);
          let svgText = (await readDownloadBuffer(dl)).toString("utf8");
          if (solidHex) svgText = addSvgBackground(svgText, solidHex, opts.pad);
          const svgPath = path.join(outDir, `${stem}.svg`);
          fs.writeFileSync(svgPath, svgText, "utf8");
          console.log(`${path.basename(svgPath)}  -> ${svgPath}`);
        }
        if (wantPng) {
          const [dl] = await Promise.all([page.waitForEvent("download"), pngBtn.click()]);
          let pngBuf = await readDownloadBuffer(dl);
          if (solidHex) {
            pngBuf = await compositePngOnCanvas(page, pngBuf, solidHex, Math.round(opts.pad * opts.scale));
          }
          const pngPath = path.join(outDir, `${stem}.png`);
          fs.writeFileSync(pngPath, pngBuf);
          const dims = await page.evaluate(async (b64) => {
            const img = new Image();
            img.src = `data:image/png;base64,${b64}`;
            await img.decode();
            return { w: img.naturalWidth, h: img.naturalHeight };
          }, pngBuf.toString("base64"));
          console.log(`${path.basename(pngPath)}  ${dims.w}x${dims.h}  -> ${pngPath}`);
        }
      } else {
        const drawing = (await target.locator(".diagram-drawing").count()) > 0 ? target.locator(".diagram-drawing") : target;
        if (wantSvg) {
          const svgEl = (await drawing.locator("svg").count()) > 0 ? drawing.locator("svg").first() : drawing;
          const tagName = await svgEl.evaluate((el) => el.tagName.toLowerCase());
          if (tagName === "svg") {
            let svgText = await svgEl.evaluate((el) => el.outerHTML);
            if (solidHex) svgText = addSvgBackground(svgText, solidHex, opts.pad);
            const svgPath = path.join(outDir, `${stem}.svg`);
            fs.writeFileSync(svgPath, svgText, "utf8");
            console.log(`${path.basename(svgPath)}  -> ${svgPath}`);
          } else {
            console.warn(`warning: ${stem} has no native SVG export; skipped SVG.`);
          }
        }
        if (wantPng) {
          let pngBuf = await drawing.screenshot({ omitBackground: opts.bg !== "surface" });
          if (solidHex) {
            pngBuf = await compositePngOnCanvas(page, pngBuf, solidHex, Math.round(opts.pad * opts.scale));
          }
          const pngPath = path.join(outDir, `${stem}.png`);
          fs.writeFileSync(pngPath, pngBuf);
          console.log(`${path.basename(pngPath)}  -> ${pngPath}`);
        }
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
