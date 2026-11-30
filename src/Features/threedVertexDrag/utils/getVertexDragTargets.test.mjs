// Run: node src/Features/threedVertexDrag/utils/getVertexDragTargets.test.mjs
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
      export { default as getVertexDragTargets } from "Features/threedVertexDrag/utils/getVertexDragTargets";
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
const { getVertexDragTargets } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

const annotation = {
  type: "POLYGON",
  points: [
    { id: "A", offsetTop: 0 },
    { id: "B", offsetTop: 0 },
    { id: "C", offsetTop: 1 },
    { id: "D", offsetTop: 1 },
  ],
  // C → D is a level contour segment.
  isoHeightSegmentsIdx: [2],
  innerPoints: [
    { id: "R1", offsetTop: 2 },
    { id: "R2", offsetTop: 2 },
  ],
  innerLines: [
    {
      id: "ridge",
      isoHeight: true,
      points: [{ pointId: "R1" }, { pointId: "R2" }],
    },
    { id: "hip", points: [{ pointId: "A" }, { pointId: "R1" }] },
  ],
};
const targets = (items) =>
  Object.fromEntries(getVertexDragTargets({ annotation, items }));

test("a vertex moves alone", () => {
  assert.deepEqual(targets([{ kind: "VERTEX", pointIds: ["A"] }]), { A: 0 });
});

test("an edge moves both ends", () => {
  assert.deepEqual(targets([{ kind: "EDGE", pointIds: ["A", "R1"] }]), {
    A: 0,
    R1: 2,
    R2: 2, // R1 is an end of the level ridge
  });
});

test("an end of an isoHeight segment drags the other end", () => {
  assert.deepEqual(targets([{ kind: "VERTEX", pointIds: ["R2"] }]), {
    R2: 2,
    R1: 2,
  });
  assert.deepEqual(targets([{ kind: "VERTEX", pointIds: ["D"] }]), {
    D: 1,
    C: 1,
  });
});

test("several elements, unknown ids ignored", () => {
  assert.deepEqual(
    targets([
      { kind: "VERTEX", pointIds: ["A"] },
      { kind: "VERTEX", pointIds: ["B"] },
      { kind: "VERTEX", pointIds: ["gone"] },
    ]),
    { A: 0, B: 0 }
  );
});
