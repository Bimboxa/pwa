// Run: node src/Features/geometry/utils/partitionPolygonByInnerGraph.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The sources use extensionless / aliased imports: bundled with esbuild and
// imported from a data URL (same recipe as triangulateAnnotationGeometry.test).
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../.."
);
const bundle = await build({
  stdin: {
    contents: `
      export { default as partitionPolygonByInnerGraph } from "Features/geometry/utils/partitionPolygonByInnerGraph";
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
const {
  partitionPolygonByInnerGraph,
  triangulateAnnotationGeometry,
  getAnnotationQties,
} = await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
  );

// 10 m × 6 m rectangle.
const rect = [
  { id: "A", x: 0, y: 0 },
  { id: "B", x: 10, y: 0 },
  { id: "C", x: 10, y: 6 },
  { id: "D", x: 0, y: 6 },
];
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

function flatOf(part) {
  return [...part.augContour, ...part.extraPoints];
}
function areaOf(part) {
  const flat = flatOf(part);
  return part.tris.reduce((sum, [a, b, c]) => {
    const pa = flat[a];
    const pb = flat[b];
    const pc = flat[c];
    return (
      sum +
      Math.abs((pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x)) /
        2
    );
  }, 0);
}
// Every feature segment must be an edge of some triangle.
function assertFeaturesAreEdges(part) {
  const flat = flatOf(part);
  const edges = new Set();
  for (const [a, b, c] of part.tris) {
    for (const [i, j] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      edges.add(`${Math.min(i, j)}_${Math.max(i, j)}`);
    }
  }
  for (const [p, q] of part.featureSegments) {
    const i = flat.indexOf(p);
    const j = flat.indexOf(q);
    assert.ok(i >= 0 && j >= 0);
    assert.ok(edges.has(`${Math.min(i, j)}_${Math.max(i, j)}`));
  }
}

const hipInner = [
  { id: "R1", x: 3, y: 3, offsetTop: 2 },
  { id: "R2", x: 7, y: 3, offsetTop: 2 },
];
const hipEdges = [
  ["R1", "R2"],
  ["A", "R1"],
  ["D", "R1"],
  ["B", "R2"],
  ["C", "R2"],
];

test("hip roof: ridge + 4 hips give 4 planar faces", () => {
  const part = partitionPolygonByInnerGraph({
    contour: rect,
    innerPoints: hipInner,
    edges: hipEdges,
  });
  assert.ok(part);
  assert.equal(part.augContour.length, 4);
  assert.equal(part.extraPoints.length, 2);
  assert.equal(part.featureSegments.length, 5);
  // 2 triangles (ends) + 2 trapezoids (2 triangles each).
  assert.equal(part.tris.length, 6);
  assert.ok(near(areaOf(part), 60));
  assertFeaturesAreEdges(part);
  assert.deepEqual([...part.usedInnerIds].sort(), ["R1", "R2"]);
});

test("hip roof: developed area through triangulateAnnotationGeometry", () => {
  const res = triangulateAnnotationGeometry({
    contour: rect,
    innerPoints: hipInner,
    innerGraph: { edges: hipEdges },
  });
  assert.equal(res.innerPartitionApplied, true);
  assert.equal(res.innerLineSegments.length, 5);
  // Ends: base 6, slant height sqrt(3² + 2²); sides: (10 + 4) / 2 × the same.
  const slant = Math.sqrt(13);
  const expected = 2 * ((6 * slant) / 2) + 2 * (((10 + 4) / 2) * slant);
  assert.ok(near(res.areaTop, expected, 1e-4), `${res.areaTop} vs ${expected}`);
  // No Steiner duplicate of the ridge ends: 4 + 2 top vertices.
  assert.equal(res.positions.length / 3, 6);
});

test("pyramid: 4 lines to one apex", () => {
  const part = partitionPolygonByInnerGraph({
    contour: rect,
    innerPoints: [{ id: "P", x: 5, y: 3, offsetTop: 1 }],
    edges: [
      ["A", "P"],
      ["B", "P"],
      ["C", "P"],
      ["D", "P"],
    ],
  });
  assert.ok(part);
  assert.equal(part.tris.length, 4);
  assertFeaturesAreEdges(part);
});

test("contour to contour diagonal", () => {
  const part = partitionPolygonByInnerGraph({
    contour: rect,
    edges: [["A", "C"]],
  });
  assert.ok(part);
  assert.equal(part.tris.length, 2);
  assert.equal(part.extraPoints.length, 0);
  assertFeaturesAreEdges(part);
});

test("winding: triangles keep the orientation of the plain triangulation", () => {
  const triSign = (flat, [a, b, c]) =>
    Math.sign(
      (flat[b].x - flat[a].x) * (flat[c].y - flat[a].y) -
        (flat[b].y - flat[a].y) * (flat[c].x - flat[a].x)
    );
  for (const contour of [rect, [...rect].reverse()]) {
    const plain = triangulateAnnotationGeometry({ contour });
    const expected = Math.sign(
      (plain.positions[plain.indices[1] * 3] -
        plain.positions[plain.indices[0] * 3]) *
        (plain.positions[plain.indices[2] * 3 + 1] -
          plain.positions[plain.indices[0] * 3 + 1]) -
        (plain.positions[plain.indices[1] * 3 + 1] -
          plain.positions[plain.indices[0] * 3 + 1]) *
          (plain.positions[plain.indices[2] * 3] -
            plain.positions[plain.indices[0] * 3])
    );
    const part = partitionPolygonByInnerGraph({
      contour,
      innerPoints: hipInner,
      edges: hipEdges,
    });
    assert.ok(part);
    const flat = flatOf(part);
    for (const tri of part.tris) assert.equal(triSign(flat, tri), expected);
  }
});

test("dangling ridge: the free end still is a mesh vertex", () => {
  const part = partitionPolygonByInnerGraph({
    contour: rect,
    innerPoints: [{ id: "T", x: 4, y: 3, offsetTop: 1 }],
    edges: [["A", "T"]],
  });
  assert.ok(part);
  assert.equal(part.extraPoints.length, 1);
  assert.equal(part.featureSegments.length, 1);
  assert.ok(near(areaOf(part), 60));
  assertFeaturesAreEdges(part);
});

test("floating ridge: both ends are mesh vertices", () => {
  const part = partitionPolygonByInnerGraph({
    contour: rect,
    innerPoints: hipInner,
    edges: [["R1", "R2"]],
  });
  assert.ok(part);
  assert.equal(part.extraPoints.length, 2);
  assert.equal(part.featureSegments.length, 1);
  assert.ok(near(areaOf(part), 60));
  assertFeaturesAreEdges(part);
});

test("floating loop: bridged to the contour", () => {
  const part = partitionPolygonByInnerGraph({
    contour: rect,
    innerPoints: [
      { id: "L1", x: 4, y: 2 },
      { id: "L2", x: 6, y: 2 },
      { id: "L3", x: 5, y: 4 },
    ],
    edges: [
      ["L1", "L2"],
      ["L2", "L3"],
      ["L3", "L1"],
    ],
  });
  assert.ok(part);
  assert.equal(part.featureSegments.length, 3);
  assert.ok(near(areaOf(part), 60));
  assertFeaturesAreEdges(part);
});

test("crossing lines are split at a shared vertex", () => {
  const part = partitionPolygonByInnerGraph({
    contour: rect,
    edges: [
      ["A", "C"],
      ["B", "D"],
    ],
  });
  assert.ok(part);
  assert.equal(part.extraPoints.length, 1);
  assert.ok(near(part.extraPoints[0].x, 5) && near(part.extraPoints[0].y, 3));
  assert.equal(part.featureSegments.length, 4);
  assert.equal(part.tris.length, 4);
  assertFeaturesAreEdges(part);
});

test("a line passing over a vertex is split there", () => {
  const part = partitionPolygonByInnerGraph({
    contour: rect,
    innerPoints: [{ id: "M", x: 5, y: 3, offsetTop: 1 }],
    edges: [
      ["A", "C"],
      ["M", "B"],
    ],
  });
  assert.ok(part);
  assert.equal(part.featureSegments.length, 3);
  assertFeaturesAreEdges(part);
});

test("concave contour: a line leaving the polygon is dropped", () => {
  // L shape; E-A would run outside through the notch.
  const lShape = [
    { id: "A", x: 0, y: 0 },
    { id: "B", x: 10, y: 0 },
    { id: "C", x: 10, y: 4 },
    { id: "D", x: 4, y: 4 },
    { id: "E", x: 4, y: 10 },
    { id: "F", x: 0, y: 10 },
  ];
  assert.equal(
    partitionPolygonByInnerGraph({ contour: lShape, edges: [["C", "E"]] }),
    null
  );
  const part = partitionPolygonByInnerGraph({
    contour: lShape,
    edges: [
      ["C", "E"],
      ["A", "D"],
    ],
  });
  assert.ok(part);
  assert.equal(part.featureSegments.length, 1);
  assert.ok(near(areaOf(part), 64));
});

test("no usable edge: null", () => {
  assert.equal(
    partitionPolygonByInnerGraph({ contour: rect, edges: [["A", "B"]] }),
    null
  );
  assert.equal(
    partitionPolygonByInnerGraph({ contour: rect, edges: [["A", "ZZ"]] }),
    null
  );
});

test("with a cut: the opening is carved in the folded surface", () => {
  const hole = [
    { x: 4, y: 0.5 },
    { x: 6, y: 0.5 },
    { x: 6, y: 1.5 },
    { x: 4, y: 1.5 },
  ];
  const res = triangulateAnnotationGeometry({
    contour: rect,
    holes: [hole],
    innerPoints: hipInner,
    innerGraph: { edges: hipEdges },
  });
  assert.equal(res.innerPartitionApplied, true);
  assert.ok(near(res.areaPlanar, 58, 1e-4), res.areaPlanar);
  // The hole lies on the front pan (slope 2 / 3): its developed area is the
  // planar one scaled by sqrt(13) / 3.
  const slant = Math.sqrt(13);
  const full = 2 * ((6 * slant) / 2) + 2 * (((10 + 4) / 2) * slant);
  assert.ok(near(res.areaTop, full - (2 * slant) / 3, 1e-3), res.areaTop);
});

test("unused inner points stay Steiner points", () => {
  const res = triangulateAnnotationGeometry({
    contour: rect,
    innerPoints: [...hipInner, { id: "S", x: 5, y: 1, offsetTop: 0.5 }],
    innerGraph: { edges: hipEdges },
  });
  assert.equal(res.innerPartitionApplied, true);
  assert.equal(res.positions.length / 3, 7);
});

test("quantities: developed surface of the hip roof, dangling lines ignored", () => {
  const annotation = {
    type: "POLYGON",
    points: rect,
    innerPoints: hipInner,
    innerLines: [
      ...hipEdges.map(([a, b], i) => ({
        id: `L${i}`,
        points: [{ pointId: a }, { pointId: b }],
      })),
      { id: "gone", points: [{ pointId: "A" }, { pointId: "deleted" }] },
    ],
  };
  const qties = getAnnotationQties({ annotation, meterByPx: 1 });
  const slant = Math.sqrt(13);
  const expected = 2 * ((6 * slant) / 2) + 2 * (((10 + 4) / 2) * slant);
  assert.ok(near(qties.surface, 60, 1e-4), qties.surface);
  assert.ok(
    near(qties.surfaceDeveloped, expected, 1e-3),
    `${qties.surfaceDeveloped} vs ${expected}`
  );
});
