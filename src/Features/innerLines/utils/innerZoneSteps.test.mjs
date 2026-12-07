// Run: node --test src/Features/innerLines/utils/innerZoneSteps.test.mjs
//
// Inner zones moved as blocks ("décaissé"): stepped build of
// triangulateAnnotationGeometry (innerGraph.zones) and its quantities.
import assert from "node:assert/strict";
import { test } from "node:test";

import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../.."
);
const bundle = await build({
  stdin: {
    contents: `
      export { default as computeInnerLineZones } from "Features/innerLines/utils/computeInnerLineZones";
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
const { computeInnerLineZones, triangulateAnnotationGeometry, getAnnotationQties } =
  await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
  );

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const line = (id, a, b) => ({ id, points: [{ pointId: a }, { pointId: b }] });

// 10 m × 6 m rectangle, closed loop 2 m × 2 m in the middle.
const rect = () => [
  { id: "A", x: 0, y: 0 },
  { id: "B", x: 10, y: 0 },
  { id: "C", x: 10, y: 6 },
  { id: "D", x: 0, y: 6 },
];
const loopPoints = () => [
  { id: "P", x: 4, y: 2 },
  { id: "Q", x: 6, y: 2 },
  { id: "R", x: 6, y: 4 },
  { id: "S", x: 4, y: 4 },
];
const loopLines = () => [
  line("l1", "P", "Q"),
  line("l2", "Q", "R"),
  line("l3", "R", "S"),
  line("l4", "S", "P"),
];
const edgesOf = (lines) =>
  lines.map((l) => [l.points[0].pointId, l.points[1].pointId]);

// The zones with a delta on the one holding `seed`.
function zonesWith({ contour, innerPoints = [], innerLines, holes = [], seed, delta, side }) {
  return computeInnerLineZones({
    contour,
    innerPoints,
    innerLines,
    holes,
    faceEntries: [{ id: "e1", seed, delta, side }],
  });
}

function loopBuild({ delta, side = "TOP", height = 0 }) {
  const zones = zonesWith({
    contour: rect(),
    innerPoints: loopPoints(),
    innerLines: loopLines(),
    seed: { x: 5, y: 3 },
    delta,
    side,
  });
  return triangulateAnnotationGeometry({
    contour: rect(),
    innerPoints: loopPoints(),
    height,
    innerGraph: { edges: edgesOf(loopLines()), zones },
  });
}

// Every edge of a closed solid is shared by exactly two triangles.
function assertClosed(tri) {
  const key = (i) =>
    [0, 1, 2]
      .map((k) => Math.round(tri.positions[i * 3 + k] * 1e5))
      .join(",");
  const counts = new Map();
  for (let t = 0; t < tri.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => key(tri.indices[t + k]));
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    for (let k = 0; k < 3; k++) {
      const a = v[k];
      const b = v[(k + 1) % 3];
      const edge = a < b ? `${a}|${b}` : `${b}|${a}`;
      counts.set(edge, (counts.get(edge) || 0) + 1);
    }
  }
  const open = [...counts.entries()].filter(([, n]) => n % 2 !== 0);
  assert.equal(open.length, 0, `open edges: ${open.slice(0, 3).join(" ; ")}`);
}

const zRange = (tri) => {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 2; i < tri.positions.length; i += 3) {
    min = Math.min(min, tri.positions[i]);
    max = Math.max(max, tri.positions[i]);
  }
  return [min, max];
};

test("sheet: a raised zone gains its risers, the top area is unchanged", () => {
  const tri = loopBuild({ delta: 0.2 });
  assert.equal(tri.innerStepsApplied, true);
  assert.ok(near(tri.areaTop, 60));
  assert.ok(near(tri.areaRisers, 8 * 0.2));
  const [min, max] = zRange(tri);
  assert.ok(near(min, 0) && near(max, 0.2));
});

test("sheet: a lowered zone (pit)", () => {
  const tri = loopBuild({ delta: -0.5 });
  assert.ok(near(tri.areaRisers, 8 * 0.5));
  const [min, max] = zRange(tri);
  assert.ok(near(min, -0.5) && near(max, 0));
});

test("no delta: same mesh as without zones", () => {
  const stepped = loopBuild({ delta: 0 });
  const plain = triangulateAnnotationGeometry({
    contour: rect(),
    innerPoints: loopPoints(),
    innerGraph: { edges: edgesOf(loopLines()) },
  });
  assert.equal(stepped.innerStepsApplied, false);
  assert.equal(stepped.areaRisers, undefined);
  assert.deepEqual([...stepped.positions], [...plain.positions]);
  assert.deepEqual([...stepped.indices], [...plain.indices]);
});

test("prism, top side: volume, risers, closed solid", () => {
  const tri = loopBuild({ delta: -0.1, height: 0.3 });
  assert.ok(near(tri.volume, 60 * 0.3 - 4 * 0.1));
  assert.ok(near(tri.areaRisers, 8 * 0.1));
  assert.ok(near(tri.areaSides, 32 * 0.3));
  assertClosed(tri);
});

test("prism, bottom side: volume, risers, closed solid", () => {
  const tri = loopBuild({ delta: 0.1, side: "BOTTOM", height: 0.3 });
  assert.ok(near(tri.volume, 60 * 0.3 - 4 * 0.1));
  assert.ok(near(tri.areaRisers, 8 * 0.1));
  const [min, max] = zRange(tri);
  assert.ok(near(min, 0) && near(max, 0.3));
  assertClosed(tri);
});

test("prism: a zone on the border moves its wall", () => {
  const contour = [
    { id: "A", x: 0, y: 0 },
    { id: "M", x: 5, y: 0 },
    { id: "B", x: 10, y: 0 },
    { id: "C", x: 10, y: 6 },
    { id: "N", x: 5, y: 6 },
    { id: "D", x: 0, y: 6 },
  ];
  const innerLines = [line("l1", "M", "N")];
  const zones = zonesWith({
    contour,
    innerLines,
    seed: { x: 2, y: 3 },
    delta: 0.2,
    side: "TOP",
  });
  const tri = triangulateAnnotationGeometry({
    contour,
    height: 0.3,
    innerGraph: { edges: edgesOf(innerLines), zones },
  });
  // Left half 0.5 m thick, right half 0.3 m.
  assert.ok(near(tri.volume, 30 * 0.5 + 30 * 0.3));
  assert.ok(near(tri.areaSides, 16 * 0.5 + 16 * 0.3));
  assert.ok(near(tri.areaRisers, 6 * 0.2));
  // Not edge-to-edge closed: where the step meets the border, the wall of
  // the higher zone runs past the end of the lower one (a T-junction, split
  // by the 3D build — splitTJunctions).
});

test("an opening on the step shortens the riser", () => {
  const contour = [
    { id: "A", x: 0, y: 0 },
    { id: "M", x: 5, y: 0 },
    { id: "B", x: 10, y: 0 },
    { id: "C", x: 10, y: 6 },
    { id: "N", x: 5, y: 6 },
    { id: "D", x: 0, y: 6 },
  ];
  const cut = [
    { x: 4, y: 2 },
    { x: 6, y: 2 },
    { x: 6, y: 4 },
    { x: 4, y: 4 },
  ];
  const innerLines = [line("l1", "M", "N")];
  const zones = zonesWith({
    contour,
    innerLines,
    holes: [cut],
    seed: { x: 2, y: 3 },
    delta: 0.2,
  });
  const tri = triangulateAnnotationGeometry({
    contour,
    holes: [cut],
    innerGraph: { edges: edgesOf(innerLines), zones },
  });
  assert.equal(tri.innerStepsApplied, true);
  assert.ok(near(tri.areaTop, 56));
  // 6 m of line minus the 2 m inside the opening.
  assert.ok(near(tri.areaRisers, 4 * 0.2));
});

test("sloped surface: the zone shifts parallel, riser = length × delta", () => {
  // Slope along x: 0 m at x = 0, 1 m at x = 10.
  const contour = [
    { id: "A", x: 0, y: 0 },
    { id: "M", x: 5, y: 0, offsetTop: 0.5 },
    { id: "B", x: 10, y: 0, offsetTop: 1 },
    { id: "C", x: 10, y: 6, offsetTop: 1 },
    { id: "N", x: 5, y: 6, offsetTop: 0.5 },
    { id: "D", x: 0, y: 6 },
  ];
  const innerLines = [line("l1", "M", "N")];
  const zones = zonesWith({
    contour,
    innerLines,
    seed: { x: 8, y: 3 },
    delta: 0.2,
  });
  const tri = triangulateAnnotationGeometry({
    contour,
    innerGraph: { edges: edgesOf(innerLines), zones },
  });
  assert.ok(near(tri.areaRisers, 6 * 0.2));
  const [min, max] = zRange(tri);
  assert.ok(near(min, 0) && near(max, 1.2));
});

test("inner lines are drawn at both levels of a step", () => {
  const stepped = loopBuild({ delta: 0.2 });
  // 4 lines × 2 levels.
  assert.equal(stepped.innerLineSegments.length, 8);
  const levels = new Set(stepped.innerLineSegments.map((s) => s[2]));
  assert.deepEqual([...levels].sort(), [0, 0.2]);
});

test("quantities: the developed surface counts the risers", () => {
  // 100 px / m.
  const meterByPx = 0.01;
  const px = (points) => points.map((p) => ({ ...p, x: p.x * 100, y: p.y * 100 }));
  const annotation = {
    type: "POLYGON",
    closeLine: true,
    points: px(rect()),
    innerPoints: px(loopPoints()),
    innerLines: loopLines(),
  };
  annotation.innerLineZones = zonesWith({
    contour: annotation.points,
    innerPoints: annotation.innerPoints,
    innerLines: annotation.innerLines,
    seed: { x: 500, y: 300 },
    delta: 0.2,
  });
  const qties = getAnnotationQties({ annotation, meterByPx });
  assert.ok(near(qties.surface, 60, 1e-4));
  assert.ok(near(qties.surfaceDeveloped, 60 + 8 * 0.2, 1e-4));

  const flat = getAnnotationQties({
    annotation: { ...annotation, innerLineZones: undefined },
    meterByPx,
  });
  assert.ok(near(flat.surface, 60, 1e-4));
});
