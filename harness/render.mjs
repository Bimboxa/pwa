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

import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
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

const PAGE_BY_KIND = {
  scene3d: "harness/scene3d/index.html",
  map2d: "harness/map2d/index.html",
};

// <scene.json> <out.png>, or <scenes dir> <out dir> (one PNG per scene,
// sub-folders included).
async function listJobs(scenePath, outPath) {
  if (!(await stat(scenePath)).isDirectory()) {
    return [{ scenePath, outPath }];
  }
  const entries = await readdir(scenePath, { recursive: true });
  return entries
    .filter((entry) => entry.endsWith(".json"))
    .sort()
    .map((entry) => ({
      scenePath: path.join(scenePath, entry),
      outPath: path.join(outPath, entry.replace(/\.json$/, ".png")),
    }));
}

async function renderScene({ browser, baseUrl, scenePath, outPath }) {
  const scene = JSON.parse(await readFile(scenePath, "utf8"));
  const kind = scene.kind ?? "scene3d";
  const pagePath = PAGE_BY_KIND[kind];
  if (!pagePath) throw new Error(`unknown scene kind "${kind}"`);
  const size = { width: 1600, height: 1000, pixelRatio: 2, ...scene.size };

  // scene3d renders at its pixel ratio itself (WebGL buffer); a DOM page is
  // screenshot at that device scale factor.
  const page = await browser.newPage({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: kind === "scene3d" ? 1 : size.pixelRatio,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(`${baseUrl}/${pagePath}`, {
      waitUntil: "domcontentloaded",
      timeout: 120000,
    });
    await page.waitForFunction(() => Boolean(window.__harness), null, {
      timeout: 120000,
    });
    const result = await page.evaluate(
      (s) => window.__harness.render(s),
      scene
    );
    const png = result.dataUrl
      ? Buffer.from(result.dataUrl.split(",")[1], "base64")
      : await page.locator(result.selector).screenshot({ type: "png" });
    await mkdir(path.dirname(path.resolve(outPath)), { recursive: true });
    await writeFile(outPath, png);
    console.log(`${outPath} (${png.length} bytes)`);
    errors.forEach((message) => console.error(`  [page error] ${message}`));
  } finally {
    await page.close();
  }
}

async function main() {
  const [scenePath, outPath] = process.argv.slice(2);
  if (!scenePath || !outPath) {
    console.error(
      "usage: node harness/render.mjs <scene.json | scenes dir> <out.png | out dir>"
    );
    process.exit(1);
  }
  const jobs = await listJobs(scenePath, outPath);
  const { chromium } = loadPlaywright();

  const server = await createServer({
    root: repoRoot,
    logLevel: "error",
    server: { port: 0, host: "127.0.0.1" },
  });
  await server.listen();
  const baseUrl = `http://127.0.0.1:${server.httpServer.address().port}`;

  // WebGL without a GPU: software rendering (SwiftShader).
  const browser = await chromium.launch({
    args: [
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist",
    ],
  });
  let failures = 0;
  try {
    for (const job of jobs) {
      try {
        await renderScene({ browser, baseUrl, ...job });
      } catch (error) {
        failures += 1;
        console.error(`${job.scenePath}: ${error.message ?? error}`);
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
  if (failures) process.exit(1);
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
