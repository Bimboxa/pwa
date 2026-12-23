// Renders a declarative scene to a PNG with the real 3D editor classes.
//
//   node harness/render.mjs harness/scenes/wall2m.json output/wall2m.png
//
// Starts its own Vite dev server (the repo's config, so the Features/… aliases
// apply), opens harness/scene3d/index.html in headless Chromium and writes
// the PNG returned by window.__harness.render(scene).
//
// Playwright is deliberately NOT a dependency of the repo: it must be
// installed where this runs (it is in the Claude cloud sessions).

/* global window -- page.evaluate callbacks run in the browser */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

function loadPlaywright() {
  // require(), not import: it also honours NODE_PATH (global installs).
  try {
    return createRequire(import.meta.url)("playwright");
  } catch {
    throw new Error(
      "Playwright is not installed. It is not a dependency of this repo: " +
        "install it globally (npm i -g playwright) or run this in an " +
        "environment that ships it."
    );
  }
}

async function main() {
  const [scenePath, outPath] = process.argv.slice(2);
  if (!scenePath || !outPath) {
    console.error("usage: node harness/render.mjs <scene.json> <out.png>");
    process.exit(1);
  }
  const scene = JSON.parse(await readFile(scenePath, "utf8"));
  const size = { width: 1600, height: 1000, ...scene.size };
  const { chromium } = loadPlaywright();

  const server = await createServer({
    root: repoRoot,
    logLevel: "error",
    server: { port: 0, host: "127.0.0.1" },
  });
  await server.listen();
  const { port } = server.httpServer.address();

  // WebGL without a GPU: software rendering (SwiftShader).
  const browser = await chromium.launch({
    args: [
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist",
    ],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: size.width, height: size.height },
    });
    page.on("pageerror", (error) => console.error("[page]", error.message));
    await page.goto(`http://127.0.0.1:${port}/harness/scene3d/index.html`, {
      waitUntil: "domcontentloaded",
      timeout: 120000,
    });
    await page.waitForFunction(() => Boolean(window.__harness), null, {
      timeout: 120000,
    });
    const dataUrl = await page.evaluate(
      (s) => window.__harness.render(s),
      scene
    );
    const png = Buffer.from(dataUrl.split(",")[1], "base64");
    await mkdir(path.dirname(path.resolve(outPath)), { recursive: true });
    await writeFile(outPath, png);
    console.log(`${outPath} (${png.length} bytes)`);
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
