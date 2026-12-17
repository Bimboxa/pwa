// Run: node src/Features/geometry/utils/triangulateAnnotationGeometry.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The sources use extensionless / aliased imports: bundled with esbuild and
// imported from a data URL (same recipe as subtractAnnotationGeometries.test).
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../.."
);
const bundle = await build({
  stdin: {
    contents: `
      export { default as triangulateAnnotationGeometry } from "Features/geometry/utils/triangulateAnnotationGeometry";
      export { default as getAnnotationQties } from "Features/annotations/utils/getAnnotationQties";
    `,
    resolveDir: root,
    loader: "js",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  alias: { Features: path.join(root, "src/Features") },
  logLevel: "silent",
});
const { triangulateAnnotationGeometry, getAnnotationQties } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

const contour = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 3 },
  { x: 0, y: 3 },
];
const near = (a, b) => Math.abs(a - b) < 1e-9;

test("openTop: the prism without its top face", () => {
  const closed = triangulateAnnotationGeometry({ contour, height: 1 });
  const open = triangulateAnnotationGeometry({
    contour,
    height: 1,
    openTop: true,
  });

  assert.ok(near(closed.areaTop, 6));
  assert.equal(open.topRange[1], 0);
  assert.equal(open.areaTop, 0);
  assert.ok(near(open.areaBottom, 6));
  assert.ok(near(open.areaSides, 10));
  assert.ok(near(open.volume, closed.volume));
  assert.equal(open.indices.length, closed.indices.length - closed.topRange[1]);

  // No triangle left at the top level.
  for (let i = 0; i < open.indices.length; i += 3) {
    const zs = [0, 1, 2].map(
      (k) => open.positions[open.indices[i + k] * 3 + 2]
    );
    assert.ok(!zs.every((z) => near(z, 1)));
  }
});

test("openTop: no effect without a height", () => {
  const sheet = triangulateAnnotationGeometry({ contour, openTop: true });
  assert.ok(near(sheet.areaTop, 6));
  assert.ok(sheet.topRange[1] > 0);
});

test("quantities of a « Fosse »: bottom + sides, the top is not counted", () => {
  // 2 m × 3 m footprint, 1 m deep, 1 px = 1 m.
  const annotation = { type: "POLYGON", points: contour, height: 1 };
  const args = { meterByPx: 1 };
  const closed = getAnnotationQties({ annotation, ...args });
  const open = getAnnotationQties({
    annotation: { ...annotation, shape3D: { key: "FOSSE" } },
    ...args,
  });
  assert.ok(near(closed.surfaceDeveloped, 2 * 6 + 10), closed.surfaceDeveloped);
  assert.ok(near(open.surfaceDeveloped, 6 + 10), open.surfaceDeveloped);
  assert.ok(near(open.surface, 6));

  // Per-vertex offsets: the triangulated branch drops the top too.
  const sloped = contour.map((p, i) =>
    i === 0 ? { ...p, offsetBottom: 0.0001 } : p
  );
  const openSloped = getAnnotationQties({
    annotation: { ...annotation, points: sloped, shape3D: { key: "FOSSE" } },
    ...args,
  });
  assert.ok(
    Math.abs(openSloped.surfaceDeveloped - 16) < 1e-2,
    openSloped.surfaceDeveloped
  );
});

test("openBottom: the prism without its bottom face", () => {
  const closed = triangulateAnnotationGeometry({ contour, height: 1 });
  const open = triangulateAnnotationGeometry({
    contour,
    height: 1,
    openBottom: true,
    // the two short ends hidden: an inverted U swept along y
    sideSegments: { contour: { hidden: new Set([0, 2]), labels: [] } },
  });

  assert.equal(open.bottomRange[1], 0);
  assert.equal(open.areaBottom, 0);
  assert.ok(near(open.areaTop, 6));
  assert.ok(near(open.areaSides, 6));
  assert.ok(near(open.volume, closed.volume));
});

test("« U inversé » quantities: two side faces + the top face", () => {
  const line = {
    type: "POLYLINE",
    points: [
      { x: 0, y: 0 },
      { x: 7.2, y: 0 },
    ],
    height: 0.2,
    strokeWidth: 20,
    strokeWidthUnit: "CM",
  };
  const args = { meterByPx: 1 };
  const wall = getAnnotationQties({ annotation: line, ...args });
  assert.ok(near(wall.surface, 7.2 * 0.2), wall.surface);
  for (const type of ["POLYLINE", "STRIP"]) {
    const invertedU = getAnnotationQties({
      annotation: { ...line, type, shape3D: { key: "INVERTED_U" } },
      ...args,
    });
    assert.ok(near(invertedU.length, 7.2), invertedU.length);
    assert.ok(near(invertedU.surface, 7.2 * 0.6), invertedU.surface);
  }
});

// Footprint of a 20 cm wall along (0,0) → (2,0) → (2,3), top rising 0 / 1 /
// 2 m: ring [left0, left1, left2, right2, right1, right0].
const wallRing = [
  { x: 0, y: 0.1, offsetTop: 0 },
  { x: 1.9, y: 0.1, offsetTop: 1 },
  { x: 1.9, y: 3, offsetTop: 2 },
  { x: 2.1, y: 3, offsetTop: 2 },
  { x: 2.1, y: -0.1, offsetTop: 1 },
  { x: 0, y: -0.1, offsetTop: 0 },
];
const wallQuads = [
  [0, 1, 4, 5],
  [1, 2, 3, 4],
];

test("capQuads: the top of a wall folds on the joint between two segments", () => {
  const plain = triangulateAnnotationGeometry({ contour: wallRing, height: 2 });
  const tri = triangulateAnnotationGeometry({
    contour: wallRing,
    height: 2,
    capQuads: wallQuads,
  });
  assert.equal(tri.topMesh.tris.length, 4);
  // Every top triangle stays inside one segment.
  for (const t of tri.topMesh.tris) {
    assert.ok(
      wallQuads.some((quad) => t.every((v) => quad.includes(v))),
      `triangle ${t} crosses the joint`
    );
  }
  // Same footprint, walls and winding as the earcut build.
  assert.ok(near(tri.areaPlanar, plain.areaPlanar));
  assert.ok(near(tri.areaSides, plain.areaSides));
  assert.ok(near(tri.areaBottom, plain.areaBottom));
  assert.deepEqual(tri.sideRange, plain.sideRange);
  const signOf = ({ topMesh }) => {
    const [a, b, c] = topMesh.tris[0].map((v) => topMesh.points[v]);
    return Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  };
  assert.equal(signOf(tri), signOf(plain));
});

test("capQuads: ignored with a hole or quads that do not tile the contour", () => {
  const hole = [
    { x: 0.5, y: -0.05 },
    { x: 1, y: -0.05 },
    { x: 1, y: 0.05 },
    { x: 0.5, y: 0.05 },
  ];
  for (const args of [
    { holes: [hole], capQuads: wallQuads },
    { capQuads: [wallQuads[0]] },
    { capQuads: [[0, 1, 4, 9], wallQuads[1]] },
  ]) {
    const { capQuads, ...rest } = args;
    const plain = triangulateAnnotationGeometry({
      contour: wallRing,
      height: 2,
      ...rest,
    });
    const tri = triangulateAnnotationGeometry({
      contour: wallRing,
      height: 2,
      ...rest,
      capQuads,
    });
    assert.deepEqual(tri.topMesh.tris, plain.topMesh.tris);
  }
});
