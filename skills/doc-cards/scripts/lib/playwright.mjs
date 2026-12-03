import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SKILL_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");

/**
 * Resolve Playwright from an explicit env var, local node_modules, standard ESM resolution,
 * or global package directories.
 */
export async function loadPlaywright() {
  const candidates = [];

  if (process.env.DOC_CARDS_PLAYWRIGHT) {
    const p = process.env.DOC_CARDS_PLAYWRIGHT;
    candidates.push(p.endsWith(".mjs") || p.endsWith(".js") ? p : path.join(p, "index.mjs"));
  }

  candidates.push(
    path.join(SKILL_ROOT, "node_modules/playwright/index.mjs"),
    path.join(process.cwd(), "node_modules/playwright/index.mjs")
  );

  for (const file of candidates) {
    if (file && fs.existsSync(file)) {
      return await import(pathToFileURL(file).href);
    }
  }

  try {
    return await import("playwright");
  } catch {
    // Fall through to common global module roots.
  }

  const globals = [
    "/opt/homebrew/lib/node_modules/playwright/index.mjs",
    "/usr/local/lib/node_modules/playwright/index.mjs",
    "/usr/lib/node_modules/playwright/index.mjs",
  ];

  for (const file of globals) {
    if (fs.existsSync(file)) {
      return await import(pathToFileURL(file).href);
    }
  }

  throw new Error(
    `Playwright not found. Install it once in the skill directory:\n` +
      `  cd "${SKILL_ROOT}" && npm install\n` +
      `Or set DOC_CARDS_PLAYWRIGHT=/path/to/node_modules/playwright/index.mjs`
  );
}
