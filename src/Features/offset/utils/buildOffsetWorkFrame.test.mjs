import assert from "node:assert/strict";
import { test } from "node:test";

import findEdgeLoop from "../../meshPaint/utils/findEdgeLoop.js";

import buildOffsetPlan from "./buildOffsetPlan.js";
import buildOffsetWorkFrame from "./buildOffsetWorkFrame.js";

const near = (actual, expected, tol = 1e-6) =>
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `expected ${expected}, got ${actual}`
  );

const P = (x, y, z) => ({ x, y, z });

// 4 x 2 m slab top (z = 1) with a 1 x 1 hole, and one of its vertical sides.
const top = {
  normal: P(0, 0, 1),
  centroid: P(2, 1, 1),
  area: 7,
  polygons: [
    {
      contour: [P(0, 0, 1), P(4, 0, 1), P(4, 2, 1), P(0, 2, 1)],
      holes: [[P(1, 0.5, 1), P(1, 1.5, 1), P(2, 1.5, 1), P(2, 0.5, 1)]],
    },
  ],
};
const side = {
  normal: P(0, -1, 0),
  centroid: P(2, 0, 0.5),
  area: 4,
  polygons: [
    {
      contour: [P(0, 0, 0), P(4, 0, 0), P(4, 0, 1), P(0, 0, 1)],
      holes: [],
    },
  ],
};
const index = { islands: [side, top] };
const edge = [P(0, 0, 1), P(4, 0, 1)];

test("findEdgeLoop: the plan face wins by default", () => {
  const found = findEdgeLoop(index, edge);
  assert.equal(found.islandIndex, 1);
  assert.equal(found.holeIndex, -1);
  const onSide = findEdgeLoop(index, edge, { preferNormal: P(0, -1, 0) });
  assert.equal(onSide.islandIndex, 0);
  const hole = findEdgeLoop(index, [P(1, 0.5, 1), P(1, 1.5, 1)]);
  assert.equal(hole.holeIndex, 0);
});

test("FACE frame: offset toward the inside of the face", () => {
  const frame = buildOffsetWorkFrame({
    points: edge,
    source: { type: "POLYGON", isMesh3d: true, points: [] },
    metrics: null,
    index,
  });
  assert.equal(frame.kind, "FACE");
  assert.equal(frame.unit, 1);
  // round trip
  const back = frame.toLocal(frame.to2d(P(3, 1.2, 1)));
  near(back.x, 3);
  near(back.y, 1.2);
  near(back.z, 1);
  // the frame point 0.5 m inside the face from the edge
  const inside = frame.to2d(P(2, 0.5, 1));
  const { a, b } = frame.piece;
  const normal = { x: -(b.y - a.y), y: b.x - a.x };
  const signed =
    ((inside.x - a.x) * normal.x + (inside.y - a.y) * normal.y) /
    Math.hypot(normal.x, normal.y);
  near(Math.abs(signed), 0.5);
  const plan = buildOffsetPlan({
    annotation: frame.annotation,
    target: frame.piece,
    scope: "SEGMENT",
    signedDistance: signed,
  });
  assert.equal(plan.kind, "INNER_LINE");
  const a3 = frame.toLocal(plan.segment.a);
  const b3 = frame.toLocal(plan.segment.b);
  near(a3.y, 0.5);
  near(b3.y, 0.5);
  near(a3.z, 1);
  near(Math.abs(b3.x - a3.x), 4);
});

test("PLAN frame: the edge of a flat surface is its contour", () => {
  const metrics = { imageWidth: 1000, imageHeight: 500, meterByPx: 0.01 };
  // local (0..4, 0..2) ↔ px (500..900, 250..50)
  const source = {
    type: "POLYGON",
    points: [
      { id: "a", x: 500, y: 250 },
      { id: "b", x: 900, y: 250 },
      { id: "c", x: 900, y: 50 },
      { id: "d", x: 500, y: 50 },
    ],
  };
  const frame = buildOffsetWorkFrame({
    points: edge,
    source,
    metrics,
    index,
  });
  assert.equal(frame.kind, "PLAN");
  assert.equal(frame.piece.segmentIndex, 0);
  assert.equal(frame.annotation, source);
  const local = frame.toLocal({ x: 700, y: 150 });
  near(local.x, 2);
  near(local.y, 1);
  near(local.z, 1);
});

test("a vertical edge of a surface falls back on its face", () => {
  const metrics = { imageWidth: 1000, imageHeight: 500, meterByPx: 0.01 };
  const frame = buildOffsetWorkFrame({
    points: [P(0, 0, 0), P(0, 0, 1)],
    source: { type: "POLYGON", points: [{}, {}, {}] },
    metrics,
    index,
    hitNormal: P(0, -1, 0),
  });
  assert.equal(frame.kind, "FACE");
});
