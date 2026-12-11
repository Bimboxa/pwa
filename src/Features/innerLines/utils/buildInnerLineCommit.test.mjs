// Run: node src/Features/innerLines/utils/buildInnerLineCommit.test.mjs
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
      export { default as buildInnerLineCommit } from "Features/innerLines/utils/buildInnerLineCommit";
      export { default as computeInnerLineZones } from "Features/innerLines/utils/computeInnerLineZones";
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
const { buildInnerLineCommit, computeInnerLineZones } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

// 1000 × 600 px rectangle.
const positions = new Map([
  ["A", { x: 0, y: 0 }],
  ["B", { x: 1000, y: 0 }],
  ["C", { x: 1000, y: 600 }],
  ["D", { x: 0, y: 600 }],
]);
const base = {
  id: "ann",
  type: "POLYGON",
  points: ["A", "B", "C", "D"].map((id) => ({ id, type: "square" })),
};
function idMaker() {
  let i = 0;
  return () => `n${++i}`;
}
const ends = (line) => line.points.map((p) => p.pointId);

test("ridge drawn from a corner through two free points to a corner", () => {
  const res = buildInnerLineCommit({
    annotation: base,
    positions,
    drawnPoints: [
      { x: 0, y: 0, existingPointId: "A" },
      { x: 300, y: 300 },
      { x: 700, y: 300 },
      { x: 1000, y: 0, existingPointId: "B" },
    ],
    makeId: idMaker(),
  });
  assert.ok(res);
  assert.equal(res.pointRows.length, 2);
  assert.equal(res.updates.points, undefined); // corners reused
  assert.equal(res.updates.innerPoints.length, 2);
  assert.equal(res.updates.innerLines.length, 3);
  assert.equal(res.lineIds.length, 3);
  const [r1, r2] = res.updates.innerPoints.map((p) => p.id);
  assert.deepEqual(res.updates.innerLines.map(ends), [
    ["A", r1],
    [r1, r2],
    [r2, "B"],
  ]);
});

test("second stroke reuses the interior vertex by id", () => {
  const annotation = {
    ...base,
    innerPoints: [{ id: "R1", type: "square", offsetTop: 2, offsetBottom: 0 }],
    innerLines: [{ id: "L1", points: [{ pointId: "A" }, { pointId: "R1" }] }],
  };
  const res = buildInnerLineCommit({
    annotation,
    positions: new Map([...positions, ["R1", { x: 300, y: 300 }]]),
    drawnPoints: [
      { x: 0, y: 600, existingPointId: "D" },
      { x: 300, y: 300, existingPointId: "R1" },
    ],
    makeId: idMaker(),
  });
  assert.equal(res.pointRows.length, 0);
  assert.equal(res.updates.innerPoints, undefined);
  assert.deepEqual(res.updates.innerLines.map(ends), [
    ["A", "R1"],
    ["D", "R1"],
  ]);
});

test("a point on a contour edge inserts a contour vertex, flags carried", () => {
  const annotation = {
    ...base,
    points: [
      { id: "A", type: "square", offsetTop: 1 },
      { id: "B", type: "square", offsetTop: 3 },
      { id: "C", type: "square" },
      { id: "D", type: "square" },
    ],
    hiddenSegmentsPointIds: ["A"],
    isoHeightSegmentsIdx: [0, 2],
  };
  const res = buildInnerLineCommit({
    annotation,
    positions,
    drawnPoints: [
      {
        x: 250,
        y: 0,
        snapSegment: {
          annotationId: "ann",
          segmentStartId: "A",
          segmentEndId: "B",
        },
      },
      { x: 250, y: 300 },
    ],
    makeId: idMaker(),
  });
  assert.ok(res);
  const ids = res.updates.points.map((p) => p.id);
  assert.equal(ids.length, 5);
  assert.deepEqual([ids[0], ids[2]], ["A", "B"]);
  const inserted = res.updates.points[1];
  assert.equal(inserted.offsetTop, 1.5);
  assert.deepEqual(res.updates.hiddenSegmentsPointIds, ["A", inserted.id]);
  // Legacy idx flags are migrated to ids (the insertion shifts indices).
  assert.deepEqual(res.updates.isoHeightSegmentsPointIds, [
    "A",
    "C",
    inserted.id,
  ]);
  assert.equal(res.updates.isoHeightSegmentsIdx, null);
  assert.equal(res.updates.innerLines.length, 1);
});

test("crossing an existing line splits both at a new inner point", () => {
  const annotation = {
    ...base,
    points: [
      { id: "A", type: "square" },
      { id: "B", type: "square" },
      { id: "C", type: "square", offsetTop: 4 },
      { id: "D", type: "square" },
    ],
    innerLines: [
      {
        id: "L1",
        isoHeight: true,
        points: [{ pointId: "A" }, { pointId: "C" }],
      },
    ],
  };
  const res = buildInnerLineCommit({
    annotation,
    positions,
    drawnPoints: [
      { x: 1000, y: 0, existingPointId: "B" },
      { x: 0, y: 600, existingPointId: "D" },
    ],
    makeId: idMaker(),
  });
  assert.ok(res);
  assert.equal(res.pointRows.length, 1);
  assert.deepEqual(
    { x: res.pointRows[0].x, y: res.pointRows[0].y },
    { x: 500, y: 300 }
  );
  const x = res.updates.innerPoints[0];
  assert.equal(x.offsetTop, 2); // interpolated on the existing line
  assert.equal(res.updates.innerLines.length, 4);
  assert.equal(res.updates.innerLines.filter((l) => l.isoHeight).length, 2);
  assert.equal(res.lineIds.length, 2);
});

test("points outside the polygon or in a cut are dropped", () => {
  const annotation = {
    ...base,
    cuts: [{ points: ["H1", "H2", "H3", "H4"].map((id) => ({ id })) }],
  };
  const pos = new Map([
    ...positions,
    ["H1", { x: 400, y: 200 }],
    ["H2", { x: 600, y: 200 }],
    ["H3", { x: 600, y: 400 }],
    ["H4", { x: 400, y: 400 }],
  ]);
  assert.equal(
    buildInnerLineCommit({
      annotation,
      positions: pos,
      drawnPoints: [
        { x: 0, y: 0, existingPointId: "A" },
        { x: 500, y: 300 }, // inside the cut
      ],
      makeId: idMaker(),
    }),
    null
  );
  assert.equal(
    buildInnerLineCommit({
      annotation,
      positions: pos,
      drawnPoints: [
        { x: 0, y: 0, existingPointId: "A" },
        { x: 1500, y: 300 }, // outside
        { x: 1000, y: 600, existingPointId: "C" },
      ],
      makeId: idMaker(),
    }),
    null
  );
});

test("a contour edge or an existing line is not duplicated", () => {
  assert.equal(
    buildInnerLineCommit({
      annotation: base,
      positions,
      drawnPoints: [
        { x: 0, y: 0, existingPointId: "A" },
        { x: 1000, y: 0, existingPointId: "B" },
      ],
      makeId: idMaker(),
    }),
    null
  );
});

test("dangling lines of the row are pruned on write", () => {
  const annotation = {
    ...base,
    innerLines: [
      { id: "old", points: [{ pointId: "A" }, { pointId: "gone" }] },
    ],
  };
  const res = buildInnerLineCommit({
    annotation,
    positions,
    drawnPoints: [
      { x: 0, y: 0, existingPointId: "A" },
      { x: 1000, y: 600, existingPointId: "C" },
    ],
    makeId: idMaker(),
  });
  assert.deepEqual(res.updates.innerLines.map(ends), [["A", "C"]]);
});

// Circle of radius 200 around (500, 500): two S-C-S arcs.
const circlePositions = new Map([
  ["E", { x: 700, y: 500 }],
  ["N", { x: 500, y: 300 }],
  ["W", { x: 300, y: 500 }],
  ["S", { x: 500, y: 700 }],
]);
const circle = {
  id: "circle",
  type: "POLYGON",
  points: [
    { id: "E", type: "square" },
    { id: "N", type: "circle" },
    { id: "W", type: "square" },
    { id: "S", type: "circle" },
  ],
};
const ringAround = (radius, count) =>
  Array.from({ length: count + 1 }, (_, i) => {
    const angle = (2 * Math.PI * (i % count)) / count;
    return {
      x: 500 + radius * Math.cos(angle),
      y: 500 + radius * Math.sin(angle),
    };
  });

test("a loop inside a circle is kept whole (outside its control points)", () => {
  // radius 160: outside the E-N-W-S diamond (inradius ~141), inside the arcs
  const res = buildInnerLineCommit({
    annotation: circle,
    positions: circlePositions,
    drawnPoints: ringAround(160, 32),
    makeId: idMaker(),
    tolerance: 0.5,
  });
  assert.ok(res);
  assert.equal(res.lineIds.length, 32);
  assert.equal(res.updates.innerPoints.length, 32);
  assert.equal(res.updates.points, undefined);

  const at = new Map(circlePositions);
  for (const row of res.pointRows) at.set(row.id, row);
  const resolve = (ref) => ({ ...ref, ...at.get(ref.id) });
  const zones = computeInnerLineZones({
    contour: circle.points.map(resolve),
    innerPoints: res.updates.innerPoints.map(resolve),
    innerLines: res.updates.innerLines,
  });
  // the disc and the ring around it
  assert.equal(zones.length, 2);
  assert.equal(zones.filter((zone) => zone.holes.length === 1).length, 1);
});

test("a point outside the arc is still dropped", () => {
  assert.equal(
    buildInnerLineCommit({
      annotation: circle,
      positions: circlePositions,
      drawnPoints: [
        { x: 500, y: 500 },
        { x: 720, y: 500 },
      ],
      makeId: idMaker(),
    }),
    null
  );
});
