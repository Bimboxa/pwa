// Run: node src/Features/innerLines/utils/innerLinesCuts.test.mjs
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
      export { default as clipInnerLinesToRegion, snapshotInnerLines } from "Features/innerLines/utils/clipInnerLinesToRegion";
      export { default as extendInnerLinesAfterCutRemoval } from "Features/innerLines/utils/extendInnerLinesAfterCutRemoval";
      export { default as partitionPolygonByInnerGraph } from "Features/geometry/utils/partitionPolygonByInnerGraph";
      export { default as getInnerLineEdges } from "Features/innerLines/utils/getInnerLineEdges";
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
  clipInnerLinesToRegion,
  snapshotInnerLines,
  extendInnerLinesAfterCutRemoval,
  partitionPolygonByInnerGraph,
  getInnerLineEdges,
} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

let idCount = 0;
const makeId = () => `n${++idCount}`;
const ref = (id, offsetTop) =>
  offsetTop ? { id, type: "square", offsetTop } : { id, type: "square" };
const line = (id, a, b, props = {}) => ({
  id,
  points: [{ pointId: a }, { pointId: b }],
  ...props,
});

// Adds a cut then removes it, the way the services chain the two utils.
function addCut({ annotation, positions, cutPoints }) {
  const before = snapshotInnerLines(annotation, positions);
  const pos = new Map(positions);
  const n = (annotation.cuts || []).length;
  const cut = {
    points: cutPoints.map((p, i) => {
      pos.set(`cut${n}_${i}`, p);
      return { id: `cut${n}_${i}` };
    }),
  };
  const after = { ...annotation, cuts: [...(annotation.cuts || []), cut] };
  const res = clipInnerLinesToRegion({
    annotation: after,
    positions: pos,
    before,
    makeId,
  });
  if (!res) return { annotation: after, positions: pos, res };
  for (const row of res.pointRows) pos.set(row.id, { x: row.x, y: row.y });
  return { annotation: { ...after, ...res.updates }, positions: pos, res };
}
function removeLastCut({ annotation, positions }) {
  const cuts = annotation.cuts.slice(0, -1);
  const removed = annotation.cuts[annotation.cuts.length - 1];
  const after = { ...annotation, cuts };
  const res = extendInnerLinesAfterCutRemoval({
    annotation: after,
    positions,
    removedRing: removed.points.map((r) => positions.get(r.id)),
    makeId,
  });
  if (!res) return { annotation: after, positions, res };
  const pos = new Map(positions);
  for (const row of res.pointRows) pos.set(row.id, { x: row.x, y: row.y });
  return { annotation: { ...after, ...res.updates }, positions: pos, res };
}
// Lines as sorted "x,y|x,y" strings (rounded to the pixel).
function geometry({ annotation, positions }) {
  const key = (id) => {
    const p = positions.get(id);
    return `${Math.round(p.x)},${Math.round(p.y)}`;
  };
  return getInnerLineEdges(annotation)
    .map(([a, b]) => [key(a), key(b)].sort().join("|"))
    .sort();
}

// --- The « Dalle (contour) » slab of the request ---------------------------

const slabPoints = {
  P0: [1190.761, 1831.543],
  P1: [1634.4, 1816.592],
  P2: [2078.039, 1801.641],
  P3: [2075.125, 1447.794],
  P4: [2073.028, 1193.264],
  P5: [2070.523, 889.075],
  P6: [2068.017, 584.887],
  P7: [1734.009, 581.397],
  P8: [1400, 577.907],
  P9: [1295.38, 1204.725],
  I0: [1684.204, 1198.994],
  I1: [1841.96, 889.075],
  I2: [1841.96, 1450.949],
  I3: [1841.96, 1196.669],
};
const slabPositions = new Map(
  Object.entries(slabPoints).map(([id, [x, y]]) => [id, { x, y }])
);
const slab = {
  id: "slab",
  type: "POLYGON",
  points: ["P0", "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9"].map(
    (id) => ref(id)
  ),
  innerPoints: ["I0", "I1", "I2", "I3"].map((id) => ({
    id,
    type: "square",
    offsetTop: 0,
    offsetBottom: 0,
  })),
  innerLines: [
    line("l1", "P9", "I0"),
    line("l2", "I0", "I3"),
    line("l3", "I3", "P4"),
    line("l4", "P7", "I0"),
    line("l5", "I0", "P1"),
    line("l6", "P5", "I1"),
    line("l7", "I1", "I3"),
    line("l8", "I3", "I2"),
    line("l9", "I2", "P3"),
  ],
};
const slabCut = [
  { x: 1513.06, y: 1043.289 },
  { x: 1958.808, y: 1043.289 },
  { x: 1958.808, y: 1292.032 },
  { x: 1513.06, y: 1292.032 },
];

test("slab: the opening clips the lines on its edges", () => {
  const state = addCut({
    annotation: slab,
    positions: slabPositions,
    cutPoints: slabCut,
  });
  assert.ok(state.res);
  const { annotation, positions } = state;
  // I0 and I3 were in the opening; 6 clip points sit on its edges.
  const innerIds = annotation.innerPoints.map((r) => r.id);
  assert.ok(!innerIds.includes("I0") && !innerIds.includes("I3"));
  assert.ok(innerIds.includes("I1") && innerIds.includes("I2"));
  assert.equal(innerIds.length, 8);
  assert.equal(state.res.pointRows.length, 6);
  // l2 (inside the opening) is gone, l6 / l9 are untouched.
  assert.equal(annotation.innerLines.length, 8);
  assert.ok(annotation.innerLines.some((l) => l.id === "l6"));
  assert.ok(annotation.innerLines.some((l) => l.id === "l9"));
  assert.deepEqual(geometry(state), [
    "1295,1205|1513,1202",
    "1634,1817|1677,1292",
    "1697,1043|1734,581",
    "1842,1043|1842,889",
    "1842,1292|1842,1451",
    "1842,1451|2075,1448",
    "1842,889|2071,889",
    "1959,1195|2073,1193",
  ]);
  // No line end in the void, no line through the opening.
  for (const l of annotation.innerLines) {
    const [a, b] = l.points.map((p) => positions.get(p.pointId));
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const inCut =
      mid.x > 1513.06 &&
      mid.x < 1958.808 &&
      mid.y > 1043.289 &&
      mid.y < 1292.032;
    assert.ok(!inCut);
  }
  // The partition still resolves with the clipped graph.
  const contour = annotation.points.map((r) => ({
    ...positions.get(r.id),
    id: r.id,
  }));
  const part = partitionPolygonByInnerGraph({
    contour,
    innerPoints: annotation.innerPoints.map((r) => ({
      ...positions.get(r.id),
      id: r.id,
    })),
    edges: getInnerLineEdges(annotation),
  });
  assert.ok(part);
});

test("slab: removing the opening restores the original lines", () => {
  const original = geometry({ annotation: slab, positions: slabPositions });
  const withCut = addCut({
    annotation: slab,
    positions: slabPositions,
    cutPoints: slabCut,
  });
  const restored = removeLastCut(withCut);
  assert.ok(restored.res);
  assert.deepEqual(geometry(restored), original);
  assert.equal(restored.annotation.innerLines.length, 9);
  // The two junctions are back, the clip points are dissolved.
  assert.equal(restored.annotation.innerPoints.length, 4);
  assert.equal(restored.annotation.points.length, 10);
});

// --- 1000 × 600 rectangle --------------------------------------------------

const rectPositions = new Map([
  ["A", { x: 0, y: 0 }],
  ["B", { x: 1000, y: 0 }],
  ["C", { x: 1000, y: 600 }],
  ["D", { x: 0, y: 600 }],
  ["M", { x: 0, y: 300 }],
  ["N", { x: 1000, y: 300 }],
]);
const rect = {
  id: "rect",
  type: "POLYGON",
  points: ["A", "B", "N", "C", "D", "M"].map((id) => ref(id)),
};
const square = (x0, y0, x1, y1) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

test("a line away from the cut is kept as it is", () => {
  const annotation = { ...rect, innerLines: [line("l1", "M", "N")] };
  const state = addCut({
    annotation,
    positions: rectPositions,
    cutPoints: square(100, 400, 200, 500),
  });
  assert.equal(state.res, null);
});

test("heights are interpolated on the clip points, iso flag kept", () => {
  const annotation = {
    ...rect,
    points: rect.points.map((r) => (r.id === "N" ? ref("N", 2) : r)),
    innerLines: [line("l1", "M", "N", { isoHeight: true })],
  };
  const state = addCut({
    annotation,
    positions: rectPositions,
    cutPoints: square(400, 200, 600, 400),
  });
  assert.deepEqual(geometry(state), ["0,300|400,300", "1000,300|600,300"]);
  assert.ok(state.annotation.innerLines.every((l) => l.isoHeight === true));
  const tops = state.annotation.innerPoints
    .map((r) => r.offsetTop)
    .sort((a, b) => a - b);
  assert.ok(Math.abs(tops[0] - 0.8) < 1e-9 && Math.abs(tops[1] - 1.2) < 1e-9);

  const restored = removeLastCut(state);
  assert.deepEqual(geometry(restored), ["0,300|1000,300"]);
  assert.equal(restored.annotation.innerPoints.length, 0);
  assert.equal(restored.annotation.innerLines[0].isoHeight, true);
});

test("an AUTO line through the cut is dropped", () => {
  const annotation = {
    ...rect,
    innerLines: [line("l1", "M", "N", { isAuto: true })],
  };
  const state = addCut({
    annotation,
    positions: rectPositions,
    cutPoints: square(400, 200, 600, 400),
  });
  assert.deepEqual(state.annotation.innerLines, []);
  assert.deepEqual(state.annotation.innerPoints, []);
});

test("removal: an L corner hidden by the cut becomes a cross", () => {
  const positions = new Map(rectPositions);
  positions.set("K", { x: 500, y: 300 });
  positions.set("T", { x: 500, y: 0 });
  const annotation = {
    ...rect,
    points: ["A", "T", "B", "N", "C", "D", "M"].map((id) => ref(id)),
    innerPoints: [{ id: "K", type: "square", offsetTop: 0, offsetBottom: 0 }],
    innerLines: [line("l1", "M", "K"), line("l2", "K", "T")],
  };
  const withCut = addCut({
    annotation,
    positions,
    cutPoints: square(400, 200, 600, 400),
  });
  assert.deepEqual(geometry(withCut), ["0,300|400,300", "500,0|500,200"]);
  const restored = removeLastCut(withCut);
  // Both extensions go on to the contour, crossing at (500, 300).
  assert.deepEqual(geometry(restored), [
    "0,300|500,300",
    "1000,300|500,300",
    "500,0|500,300",
    "500,300|500,600",
  ]);
  // A vertex was inserted on the bottom edge; N was reused.
  assert.equal(restored.annotation.points.length, 8);
});

test("removal: an extension stops on an existing line", () => {
  const positions = new Map(rectPositions);
  positions.set("T", { x: 800, y: 0 });
  positions.set("U", { x: 800, y: 600 });
  positions.set("K", { x: 600, y: 300 });
  const annotation = {
    ...rect,
    points: ["A", "T", "B", "N", "C", "U", "D", "M"].map((id) => ref(id)),
    innerPoints: [{ id: "K", type: "square", offsetTop: 0, offsetBottom: 0 }],
    // M → K ends in the future cut; T → U stands to the right of it.
    innerLines: [line("l1", "M", "K"), line("l2", "T", "U")],
  };
  const withCut = addCut({
    annotation,
    positions,
    cutPoints: square(500, 200, 700, 400),
  });
  assert.deepEqual(geometry(withCut), ["0,300|500,300", "800,0|800,600"]);
  assert.ok(!withCut.annotation.innerPoints.some((r) => r.id === "K"));
  const restored = removeLastCut(withCut);
  assert.deepEqual(geometry(restored), [
    "0,300|800,300",
    "800,0|800,300",
    "800,300|800,600",
  ]);
  assert.equal(restored.annotation.innerPoints.length, 1);
});

test("removal: stops on the edge of a remaining cut", () => {
  const annotation = { ...rect, innerLines: [line("l1", "M", "N")] };
  const first = addCut({
    annotation,
    positions: rectPositions,
    cutPoints: square(100, 200, 300, 400),
  });
  const second = addCut({
    annotation: first.annotation,
    positions: first.positions,
    cutPoints: square(500, 200, 700, 400),
  });
  assert.deepEqual(geometry(second), [
    "0,300|100,300",
    "1000,300|700,300",
    "300,300|500,300",
  ]);
  // Remove the second cut: the two parts facing each other are joined, the
  // first cut still clips the line.
  const restored = removeLastCut(second);
  assert.deepEqual(geometry(restored), ["0,300|100,300", "1000,300|300,300"]);
});

test("notch: lines are re-attached to the re-minted contour", () => {
  // M → N at y = 300; the contour is re-minted with a notch on the right
  // side (x 800 → 1000, y 200 → 400): N is gone.
  const before = snapshotInnerLines(
    { ...rect, innerLines: [line("l1", "M", "N")] },
    rectPositions
  );
  const positions = new Map([
    ["a", { x: 0, y: 0 }],
    ["b", { x: 1000, y: 0 }],
    ["c", { x: 1000, y: 200 }],
    ["d", { x: 800, y: 200 }],
    ["e", { x: 800, y: 400 }],
    ["f", { x: 1000, y: 400 }],
    ["g", { x: 1000, y: 600 }],
    ["h", { x: 0, y: 600 }],
    ["m", { x: 0, y: 300 }],
  ]);
  const annotation = {
    id: "rect",
    type: "POLYGON",
    points: ["a", "b", "c", "d", "e", "f", "g", "h", "m"].map((id) => ref(id)),
    innerLines: [line("l1", "M", "N")],
  };
  const res = clipInnerLinesToRegion({
    annotation,
    positions,
    before,
    makeId,
  });
  assert.ok(res);
  assert.equal(res.updates.innerLines.length, 1);
  const ends = res.updates.innerLines[0].points.map((p) => p.pointId);
  // Reuses the new vertex at M's place, inserts one on the notch edge.
  assert.ok(ends.includes("m"));
  assert.equal(res.updates.points.length, 10);
  assert.equal(res.pointRows.length, 1);
  assert.deepEqual(
    { x: Math.round(res.pointRows[0].x), y: Math.round(res.pointRows[0].y) },
    { x: 800, y: 300 }
  );
  assert.deepEqual(res.updates.innerPoints, []);
});
