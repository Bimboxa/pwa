// « Soustraire définitivement » computed headlessly (buildBakedSubtractionMesh,
// no db) with the REAL 3D builders, and the « Crayon » edge added on the
// carved mesh (the editMesh step of the bake).
// Run: node src/Features/annotationMesh3d/services/bakeAnnotationSubtractionsService.test.mjs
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

// Only the database layer is stubbed (Dexie opens IndexedDB at import): a
// CommonJS proxy, so every named import resolves at runtime.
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
      export { default as splitMesh3dAlongPath } from "Features/annotationMesh3d/utils/splitMesh3dAlongPath";
      export { normalizedToLocal } from "Features/annotationMesh3d/utils/mesh3dFrame";
      export { getFaceNormal } from "Features/annotationMesh3d/utils/mesh3dTopology";
      export { default as isMesh3dClosed } from "Features/annotationMesh3d/utils/isMesh3dClosed";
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
  splitMesh3dAlongPath,
  normalizedToLocal,
  getFaceNormal,
  isMesh3dClosed,
} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

// --- fixture: a pool drawn in section ---------------------------------------
// Section (vertical base map): the shell is the section polygon with its top
// segment hidden, extruded 15 m; `b` is a break point on its straight left
// wall. Plan (horizontal base map): the pit, a 0.5 m « Fosse » standing from
// −4.3 m to −3.8 m, its top in the deep floor of the shell (−3.8 m): it only
// touches the shell, from below.
const W = 2480;
const H = 1754;
const image = {
  image: { imageSize: { width: W, height: H } },
  meterByPx: 0.01693333333333333,
};
const section = {
  id: "section",
  orientation: "VERTICAL",
  angleDeg: 0,
  position: { x: 2.5, y: -1.675, z: 5 },
  ...image,
};
const plan = {
  id: "plan",
  orientation: "HORIZONTAL",
  angleDeg: 0,
  position: { x: 0, y: 0, z: 0 },
  ...image,
};
const point = (id, x, y, extra = {}) => ({ id, x, y, ...extra });
const shell = {
  id: "shell",
  type: "POLYGON",
  baseMapId: "section",
  fillColor: "#007591",
  height: 15,
  offsetZ: -15,
  points: [
    point("a", 501.811, 778.083),
    point("b", 501.811, 813.516, { isBreak: true }),
    point("c", 501.811, 866.666),
    point("d", 856.142, 866.666, { isBreak: true }),
    point("e", 1387.638, 1002.492, { isBreak: true }),
    point("f", 1978.189, 1002.492),
    point("g", 1978.189, 778.083),
  ],
  hiddenSegmentsPointIds: ["g"],
  hiddenSegmentsIdx: [6],
};
const pit = {
  id: "pit",
  type: "POLYGON",
  baseMapId: "plan",
  fillColor: "#007591",
  height: 0.5,
  offsetZ: -4.3,
  shape3D: { key: "FOSSE" },
  points: [
    point("p", 1815.788, 744.126),
    point("q", 1845.315, 744.126),
    point("r", 1845.315, 714.599),
    point("s", 1815.788, 714.599),
  ],
};
// staircase drawn on an end face: from the floor edge up to corner `g`
const stairs = [
  [1728.683, 1002.492],
  [1728.683, 957.61],
  [1778.584, 957.61],
  [1778.584, 912.728],
  [1828.485, 912.728],
  [1828.485, 867.847],
  [1878.387, 867.847],
  [1878.387, 822.965],
  [1928.288, 822.965],
  [1928.288, 778.083],
  [1978.189, 778.083],
];
const baseMapsById = { section, plan };

const facesAlong = (mesh, axis, sign) =>
  mesh.faces.filter((face) => {
    const normal = getFaceNormal(mesh.vertices, face);
    return normal[axis] * sign > 0.99;
  });

test("a pool shell (open prism) is baked: the pit opens its floor", async () => {
  const baked = await buildBakedSubtractionMesh({
    host: shell,
    targets: [pit],
    baseMapsById,
  });
  assert.equal(baked.status, "done");
  assert.equal(baked.hollow, true);
  assert.deepEqual(baked.targetIds, ["pit"]);
  // the deep floor (normal down) carries the footprint of the pit as a hole
  const holes = facesAlong(baked.mesh, "y", -1).flatMap((f) => f.holes ?? []);
  assert.equal(holes.length, 1);
  // no top face (hidden segment)
  assert.equal(facesAlong(baked.mesh, "y", 1).length, 0);
});

test("the bake keeps the break of a straight wall (coplanar faces)", async () => {
  const baked = await buildBakedSubtractionMesh({
    host: shell,
    targets: [pit],
    baseMapsById,
  });
  // left wall: a → b and b → c stay two faces
  assert.equal(facesAlong(baked.mesh, "x", -1).length, 2);
});

test("a « Crayon » staircase splits an end face of the baked shell", async () => {
  const baked = await buildBakedSubtractionMesh({
    host: shell,
    targets: [pit],
    baseMapsById,
  });
  for (const z of [-15, 0]) {
    const path = stairs.map(([x, y]) => ({
      ...normalizedToLocal([x / W, y / H], baked.metrics),
      z,
    }));
    const split = splitMesh3dAlongPath(baked.mesh, path, { snap: true });
    assert.ok(split?.mesh, `end face at z = ${z}`);
    assert.equal(split.mesh.faces.length, baked.mesh.faces.length + 1);
  }
});

test("a closed slab dug by a pit stays a closed mesh", async () => {
  const slab = {
    id: "slab",
    type: "POLYGON",
    baseMapId: "plan",
    fillColor: "#007591",
    height: 1,
    offsetZ: 0,
    points: [
      point("a", 300, 400),
      point("b", 700, 400),
      point("c", 700, 600),
      point("d", 300, 600),
    ],
  };
  const dug = {
    ...pit,
    offsetZ: 0.5,
    height: 1,
    points: [
      point("p", 320, 480),
      point("q", 350, 480),
      point("r", 350, 520),
      point("s", 320, 520),
    ],
  };
  const baked = await buildBakedSubtractionMesh({
    host: slab,
    targets: [dug],
    baseMapsById,
  });
  assert.equal(baked.status, "done", baked.reason);
  assert.equal(baked.hollow, false);
  assert.ok(isMesh3dClosed(baked.mesh));
  // top with its pocket + bottom + 4 sides + pocket floor and 4 walls
  assert.equal(baked.mesh.faces.length, 11);
});
