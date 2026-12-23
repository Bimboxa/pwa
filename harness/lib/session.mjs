// A render session: one Vite dev server (the repo's config, so the
// Features/… aliases apply) and one headless Chromium, shared by every scene
// of a run.
//
// Playwright is deliberately NOT a dependency of the repo: it must be
// installed where this runs (it is in the Claude cloud sessions).

/* global window -- page.evaluate callbacks run in the browser */

import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

export const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../.."
);

const PAGE_BY_KIND = {
  scene3d: "harness/scene3d/index.html",
  map2d: "harness/map2d/index.html",
};
const DEFAULT_SIZE = { width: 1600, height: 1000, pixelRatio: 2 };
const LOAD_TIMEOUT_MS = 120000;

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

export async function openSession() {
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

  // Runs `run(page)` on the harness page of `kind`, loaded and ready.
  async function withPage(kind, size, run) {
    const pagePath = PAGE_BY_KIND[kind];
    if (!pagePath) throw new Error(`unknown scene kind "${kind}"`);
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
        timeout: LOAD_TIMEOUT_MS,
      });
      try {
        await page.waitForFunction(() => Boolean(window.__harness), null, {
          timeout: LOAD_TIMEOUT_MS,
        });
      } catch (error) {
        // a page that never exposes its API failed at load: say why
        throw new Error([error.message, ...errors].join("\n  "));
      }
      return await run(page);
    } finally {
      await page.close();
    }
  }

  return {
    baseUrl,

    // scene (plain object) → PNG buffer
    render(scene) {
      const kind = scene.kind ?? "scene3d";
      const size = { ...DEFAULT_SIZE, ...scene.size };
      return withPage(kind, size, async (page) => {
        const result = await page.evaluate(
          (s) => window.__harness.render(s),
          scene
        );
        return result.dataUrl
          ? Buffer.from(result.dataUrl.split(",")[1], "base64")
          : page.locator(result.selector).screenshot({ type: "png" });
      });
    },

    // scene → [{ id, type, annotation, qties }]: the quantities the app computes for
    // each annotation (getAnnotationQties)
    measure(scene) {
      return withPage("map2d", DEFAULT_SIZE, (page) =>
        page.evaluate((s) => window.__harness.measure(s), scene)
      );
    },

    // scene3d scene with an `operation` → { result, annotations }: a command
    // of the app run on the scene (see harness/scene3d/runOperation.js)
    operate(scene) {
      const size = { ...DEFAULT_SIZE, ...scene.size };
      return withPage("scene3d", size, (page) =>
        page.evaluate((s) => window.__harness.operate(s), scene)
      );
    },

    // HTML file → PDF file (A4)
    async printPdf(htmlPath, pdfPath) {
      const page = await browser.newPage();
      try {
        await page.goto(`file://${path.resolve(htmlPath)}`);
        await page.pdf({ path: pdfPath, format: "A4", printBackground: true });
      } finally {
        await page.close();
      }
    },

    async close() {
      await browser.close();
      await server.close();
    },
  };
}
