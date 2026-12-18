// « Ouverture rectangulaire » computed headlessly: the box of the opening
// (computeRectOpeningBox → buildRectOpeningCutter) carved out of hosts built
// by the REAL 3D builders (buildBakedSubtractionMesh, no db).
// Run: node src/Features/threedRectOpening/services/carveRectOpeningService.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../.."
);

// browser-only globals the builders' imports touch at load time
globalThis.self = globalThis;
globalThis.window = globalThis;
globalThis.document = {
  createElement: () => ({ getContext: () => null, style: {} }),
  addEventListener: () => {},
};
globalThis.addEventListener = () => {};
globalThis.localStorage = { getItem: () => null, setItem: () => {} };

// Only the database layer is stubbed (Dexie opens IndexedDB at import).
const isFile = (p) => fs.existsSync(p) && fs.statSync(p).isFile();
const aliases = {
  name: "aliases",
  setup(b) {
    b.onResolve({ filter: /^(dexie|App\/db\/|App\/store)/ }, () => ({
      path: "stub",
      namespace: "stub",
    }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
      contents: `const p = new Proxy(function () {}, { get: (t, k) => (k === "__esModule" ? false : p), apply: () => p, construct: () => p }); module.exports = p;`,
      loader: "js",
    }));
    b.onResolve({ filter: /^(Features|App|Styles|Data)\// }, (args) => {
      const base = path.join(root, "src", args.path);
      for (const suffix of ["", ".js", ".jsx", "/index.js"]) {
        if (isFile(base + suffix)) return { path: base + suffix };
      }
      return { path: base + ".js" };
    });
  },
};
const bundle = await build({
  stdin: {
    contents: `
      export { buildBakedSubtractionMesh } from "Features/annotationMesh3d/services/bakeAnnotationSubtractionsService";
      export { buildRectOpeningCutter } from "Features/threedRectOpening/services/carveRectOpeningService";
      export { default as computeRectOpeningBox } from "Features/threedRectOpening/utils/computeRectOpeningBox";
      export { default as isMesh3dClosed } from "Features/annotationMesh3d/utils/isMesh3dClosed";
      export { getMesh3dSignedVolume } from "Features/annotationMesh3d/utils/getMesh3dQties";
    `,
    resolveDir: root,
    loader: "js",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  define: { "import.meta.env.BASE_URL": '"/"', "import.meta.env": "{}" },
  loader: {
    ".js": "jsx",
    ".png": "dataurl",
    ".svg": "dataurl",
    ".glb": "dataurl",
  },
  logLevel: "error",
  plugins: [aliases],
});
const {
  buildBakedSubtractionMesh,
  buildRectOpeningCutter,
  computeRectOpeningBox,
  isMesh3dClosed,
  getMesh3dSignedVolume,
} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

// --- fixture: a 2 × 2 × 3 m block standing on a plan, centred on its image --
const W = 2480;
const H = 1754;
const plan = {
  id: "plan",
  orientation: "HORIZONTAL",
  angleDeg: 0,
  position: { x: 0, y: 0, z: 0 },
  image: { imageSize: { width: W, height: H } },
  meterByPx: 0.01,
};
const square = [
  { id: "a", x: W / 2 - 100, y: H / 2 - 100 },
  { id: "b", x: W / 2 + 100, y: H / 2 - 100 },
  { id: "c", x: W / 2 + 100, y: H / 2 + 100 },
  { id: "d", x: W / 2 - 100, y: H / 2 + 100 },
];
const block = {
  id: "block",
  type: "POLYGON",
  baseMapId: "plan",
  fillColor: "#007591",
  height: 3,
  offsetZ: 0,
  points: square,
};
const sheet = { ...block, id: "sheet", height: 0 };
const baseMapsById = { plan };
const USER_AXES = [
  { key: "X", dir: { x: 1, y: 0, z: 0 } },
  { key: "Y", dir: { x: 0, y: 0, z: 1 } },
  { key: "Z", dir: { x: 0, y: 1, z: 0 } },
];

async function carve(host, boxArgs) {
  const cutter = buildRectOpeningCutter(
    computeRectOpeningBox({ userAxes: USER_AXES, ...boxArgs })
  );
  return buildBakedSubtractionMesh({
    host,
    targets: [],
    baseMapsById,
    cutterObjects: [cutter],
  });
}

const near = (value, expected, tolerance = 1e-3) =>
  assert.ok(Math.abs(value - expected) < tolerance, `${value} ≠ ${expected}`);

test("a blind opening on the top face digs half its depth", async () => {
  const baked = await carve(block, {
    position: { x: 0, y: 3, z: 0 },
    normal: { x: 0, y: 1, z: 0 },
    viewDirection: { x: 0, y: -1, z: 0 },
    width: 0.5,
    height: 0.5,
    depth: 0.3,
  });
  assert.equal(baked.status, "done");
  assert.equal(isMesh3dClosed(baked.mesh), true);
  near(getMesh3dSignedVolume(baked.mesh), 12 - 0.5 * 0.5 * 0.15);
});

test("an opening on a side face, twice deeper than the block, goes through", async () => {
  const baked = await carve(block, {
    position: { x: 0, y: 1.5, z: 1 },
    normal: { x: 0, y: 0, z: 1 },
    viewDirection: { x: 0, y: 0, z: -1 },
    width: 1,
    height: 0.5,
    depth: 4.5,
  });
  assert.equal(baked.status, "done");
  assert.equal(isMesh3dClosed(baked.mesh), true);
  near(getMesh3dSignedVolume(baked.mesh), 12 - 1 * 0.5 * 2);
});

test("an opening whose back face lies on the far face goes through too", async () => {
  const baked = await carve(block, {
    position: { x: 0, y: 1.5, z: 1 },
    normal: { x: 0, y: 0, z: 1 },
    viewDirection: { x: 0, y: 0, z: -1 },
    width: 1,
    height: 0.5,
    depth: 4,
  });
  assert.equal(baked.status, "done");
  near(getMesh3dSignedVolume(baked.mesh), 12 - 1 * 0.5 * 2);
});

test("a flat sheet gets a hole", async () => {
  const baked = await carve(sheet, {
    position: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 1, z: 0 },
    viewDirection: { x: 0, y: -1, z: 0 },
    width: 0.5,
    height: 0.5,
    depth: 0.3,
  });
  assert.equal(baked.status, "done");
  assert.equal(baked.hollow, true);
  const holes = baked.mesh.faces.flatMap((face) => face.holes ?? []);
  assert.equal(holes.length, 1);
});

test("a corner anchor holds the middle of its depth edge", async () => {
  // point on the top face: only the half behind it digs the block
  const baked = await carve(block, {
    position: { x: 0, y: 3, z: 0 },
    normal: { x: 0, y: 1, z: 0 },
    viewDirection: { x: 0, y: -1, z: 0 },
    width: 0.5,
    height: 0.5,
    depth: 0.3,
    anchor: "BOTTOM_LEFT",
  });
  assert.equal(baked.status, "done");
  near(getMesh3dSignedVolume(baked.mesh), 12 - 0.5 * 0.5 * 0.15);
});

test("an opening beside the block carves nothing", async () => {
  const baked = await carve(block, {
    position: { x: 5, y: 3, z: 0 },
    normal: { x: 0, y: 1, z: 0 },
    viewDirection: { x: 0, y: -1, z: 0 },
    width: 0.5,
    height: 0.5,
    depth: 0.3,
  });
  assert.equal(baked.status, "refused");
});
