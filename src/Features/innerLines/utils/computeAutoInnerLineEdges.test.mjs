// Run: node src/Features/innerLines/utils/computeAutoInnerLineEdges.test.mjs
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
      export { default as computeAutoInnerLineEdges } from "Features/innerLines/utils/computeAutoInnerLineEdges";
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
const { computeAutoInnerLineEdges } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

// 10 m × 6 m rectangle.
const rect = (offsets = {}) =>
  [
    { id: "A", x: 0, y: 0 },
    { id: "B", x: 10, y: 0 },
    { id: "C", x: 10, y: 6 },
    { id: "D", x: 0, y: 6 },
  ].map((p) => ({ ...p, offsetTop: offsets[p.id] ?? 0 }));
const ids = (inner = []) =>
  new Set(["A", "B", "C", "D", ...inner.map((p) => p.id)]);
const keys = (edges) => edges.map(([a, b]) => [a, b].sort().join("-")).sort();

const hipEdges = [
  ["R1", "R2"],
  ["A", "R1"],
  ["D", "R1"],
  ["B", "R2"],
  ["C", "R2"],
];

test("flat polygon: no auto line", () => {
  assert.deepEqual(
    computeAutoInnerLineEdges({ contour: rect(), vertexIds: ids() }),
    []
  );
});

test("one raised corner: the diagonal the surface folds on", () => {
  const edges = computeAutoInnerLineEdges({
    contour: rect({ A: 1 }),
    vertexIds: ids(),
  });
  assert.equal(edges.length, 1);
  assert.ok(["A-C", "B-D"].includes(keys(edges)[0]));
});

test("a tilted plane folds nowhere", () => {
  // z = 0.2 * x: A, D at 0 and B, C at 2.
  assert.deepEqual(
    computeAutoInnerLineEdges({
      contour: rect({ B: 2, C: 2 }),
      vertexIds: ids(),
    }),
    []
  );
});

test("a lone raised inner point: its tent edges", () => {
  const inner = [{ id: "P", x: 5, y: 3, offsetTop: 1 }];
  const edges = computeAutoInnerLineEdges({
    contour: rect(),
    innerPoints: inner,
    vertexIds: ids(inner),
  });
  assert.ok(edges.length >= 3);
  // Every fold reaches the apex or is a diagonal of the base split.
  assert.ok(edges.filter((e) => e.includes("P")).length >= 3);
});

test("symmetric hip roof: planar faces, no auto line", () => {
  const inner = [
    { id: "R1", x: 3, y: 3, offsetTop: 2 },
    { id: "R2", x: 7, y: 3, offsetTop: 2 },
  ];
  assert.deepEqual(
    computeAutoInnerLineEdges({
      contour: rect(),
      innerPoints: inner,
      manualEdges: hipEdges,
      vertexIds: ids(inner),
    }),
    []
  );
});

test("one ridge end moved in height: the two side faces get a diagonal", () => {
  const inner = [
    { id: "R1", x: 3, y: 3, offsetTop: 2 },
    { id: "R2", x: 7, y: 3, offsetTop: 3 },
  ];
  const edges = computeAutoInnerLineEdges({
    contour: rect(),
    innerPoints: inner,
    manualEdges: hipEdges,
    vertexIds: ids(inner),
  });
  // One diagonal per trapezoid (A-B-R2-R1 and D-C-R2-R1).
  assert.equal(edges.length, 2);
  for (const key of keys(edges)) {
    assert.ok(["A-R2", "B-R1", "D-R2", "C-R1"].includes(key), key);
  }

  // Stable: with those folds as constraints, nothing else folds.
  const again = computeAutoInnerLineEdges({
    contour: rect(),
    innerPoints: inner,
    manualEdges: [...hipEdges, ...edges],
    vertexIds: ids(inner),
  });
  assert.deepEqual(again, []);
});
