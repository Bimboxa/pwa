// « Transformer en mesh les objets 3D paramétriques »: a revolution built by
// the REAL 3D builder, frozen into a face mesh (readParametricMesh) and
// crossed by a box — the curve is drawn on both.
// Run: node --test src/Features/annotationIntersection/services/intersectParametric.test.mjs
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

// The database, the store and the UI layers are stubbed: a CommonJS proxy,
// so every named import resolves at runtime.
const isFile = (p) => fs.existsSync(p) && fs.statSync(p).isFile();
const aliases = {
  name: "aliases",
  setup(b) {
    b.onResolve(
      { filter: /^(dexie|App\/db\/|App\/store|@mui\/|@emotion\/|react)/ },
      () => ({ path: "stub", namespace: "stub" })
    );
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
      export { readParametricMesh } from "Features/annotationIntersection/services/intersectAnnotationsService";
      export { default as imprintMesh3dByIntersection } from "Features/annotationIntersection/utils/imprintMesh3dByIntersection";
      export { default as createAnnotationObject3D } from "Features/threedEditor/js/utilsAnnotationsManager/createAnnotationObject3D";
      export { getFaceArea, getFaceLoops } from "Features/annotationMesh3d/utils/mesh3dTopology";
      export * as THREE from "three";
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
  readParametricMesh,
  imprintMesh3dByIntersection,
  createAnnotationObject3D,
  getFaceArea,
  getFaceLoops,
  THREE,
} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

// The user case: a profile drawn on a section (a 5 m radius drum, an arc,
// a narrower neck) revolved around a vertical axis of the page.
const METRICS = { imageWidth: 1754, imageHeight: 2480, meterByPx: 0.008467 };
const REVOLUTION = {
  id: "revolution",
  type: "POLYLINE",
  strokeColor: "#423188",
  strokeWidth: 2,
  strokeWidthUnit: "PX",
  strokeOpacity: 0.8,
  points: [
    { id: "a", type: "square", x: 1467.551, y: 2232 },
    { id: "b", type: "square", x: 1467.551, y: 1358.11 },
    { id: "c", type: "circle", x: 1113.22, y: 1121.89 },
    { id: "d", type: "square", x: 877, y: 1050.898 },
  ],
  shape3D: { key: "REVOLUTION", axisAnnotationId: "axis" },
  revolutionAxisPoints: [
    { x: 877, y: 2232 },
    { x: 877, y: 2132 },
  ],
};

const v = (x, y, z) => ({ x, y, z });
function box(x0, y0, z0, x1, y1, z1) {
  const vertices = [
    v(x0, y0, z0),
    v(x1, y0, z0),
    v(x1, y1, z0),
    v(x0, y1, z0),
    v(x0, y0, z1),
    v(x1, y0, z1),
    v(x1, y1, z1),
    v(x0, y1, z1),
  ];
  const faces = [
    [3, 2, 1, 0],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ].map((loop) => ({ loop, holes: [] }));
  return { vertices, faces };
}
const totalArea = (mesh) =>
  mesh.faces.reduce((sum, face) => sum + getFaceArea(mesh.vertices, face), 0);

test("a revolution is frozen into a mesh and gets the curve of a box", () => {
  const object = createAnnotationObject3D(
    { ...REVOLUTION, _noAntiAliasingShrink: true },
    METRICS,
    { antiAliasingShrink: false }
  );
  assert.ok(object);
  const frame = new THREE.Group();
  frame.add(object);
  frame.updateMatrixWorld(true);

  const read = readParametricMesh(REVOLUTION, { object, frame });
  assert.ok(read, "the lathe converts to a face mesh");
  const lathe = read.mesh;
  assert.ok(lathe.faces.length > 64);

  // A box going through the drum wall, in the frame of the section.
  let min = v(Infinity, Infinity, Infinity);
  let max = v(-Infinity, -Infinity, -Infinity);
  for (const p of lathe.vertices) {
    for (const k of ["x", "y", "z"]) {
      min[k] = Math.min(min[k], p[k]);
      max[k] = Math.max(max[k], p[k]);
    }
  }
  const radius = (max.x - min.x) / 2;
  assert.ok(Math.abs(radius - 5) < 0.05, `radius ${radius}`);
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const cutter = box(
    cx + radius - 2,
    min.y + 1,
    cz - 1,
    cx + radius + 2,
    min.y + 3,
    cz + 1
  );
  const side = (p) =>
    Math.max(
      cutter.vertices[0].x - p.x,
      p.x - cutter.vertices[6].x,
      cutter.vertices[0].y - p.y,
      p.y - cutter.vertices[6].y,
      cutter.vertices[0].z - p.z,
      p.z - cutter.vertices[6].z
    );

  const onLathe = imprintMesh3dByIntersection(lathe, [cutter]);
  assert.ok(onLathe, "the curve is drawn on the lathe");
  assert.equal(onLathe.danglingCount, 0);
  assert.ok(Math.abs(totalArea(onLathe.mesh) - totalArea(lathe)) < 1e-4);
  onLathe.mesh.faces.forEach((face, faceIndex) => {
    let hasIn = false;
    let hasOut = false;
    for (const loop of getFaceLoops(face)) {
      for (const vi of loop) {
        const s = side(onLathe.mesh.vertices[vi]);
        if (s > 2e-3) hasOut = true;
        if (s < -2e-3) hasIn = true;
      }
    }
    assert.ok(!(hasIn && hasOut), `face ${faceIndex} straddles the box`);
  });

  const onBox = imprintMesh3dByIntersection(cutter, [lathe]);
  assert.ok(onBox, "the curve is drawn on the box");
  assert.equal(onBox.danglingCount, 0);
  assert.ok(Math.abs(totalArea(onBox.mesh) - totalArea(cutter)) < 1e-6);
});
