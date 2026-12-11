import assert from "node:assert/strict";
import { test } from "node:test";

import buildOffsetPlan, {
  getSignedDistanceToSegment,
} from "./buildOffsetPlan.js";

const near = (actual, expected, tol = 1e-6) =>
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `expected ${expected}, got ${actual}`
  );
const nearPoint = (p, x, y) => {
  near(p.x, x);
  near(p.y, y);
};

// 100 x 60 rectangle, hole 20 x 20 in it.
const square = (x0, y0, x1, y1, prefix) => [
  { id: `${prefix}0`, x: x0, y: y0 },
  { id: `${prefix}1`, x: x1, y: y0 },
  { id: `${prefix}2`, x: x1, y: y1 },
  { id: `${prefix}3`, x: x0, y: y1 },
];
const surface = {
  type: "POLYGON",
  points: square(0, 0, 100, 60, "c"),
  cuts: [{ points: square(40, 20, 60, 40, "h") }],
};
const contour0 = { source: "CONTOUR", segmentIndex: 0 };

test("signed distance: left of travel positive", () => {
  const d = getSignedDistanceToSegment(
    { x: 5, y: 3 },
    { x: 0, y: 0 },
    { x: 10, y: 0 }
  );
  near(d, 3);
});

test("open polyline: whole line, miter corner", () => {
  const annotation = {
    type: "POLYLINE",
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ],
  };
  const plan = buildOffsetPlan({
    annotation,
    target: { source: "LINE", segmentIndex: 0 },
    scope: "CONTINUOUS",
    signedDistance: 2,
  });
  assert.equal(plan.kind, "NEW_POLYLINE");
  assert.equal(plan.polyline.closed, false);
  nearPoint(plan.polyline.points[0], 0, 2);
  nearPoint(plan.polyline.points[1], 8, 2);
  nearPoint(plan.polyline.points[2], 8, 10);
});

test("open polyline: one segment only", () => {
  const annotation = {
    type: "POLYLINE",
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ],
  };
  const plan = buildOffsetPlan({
    annotation,
    target: { source: "LINE", segmentIndex: 1 },
    scope: "SEGMENT",
    signedDistance: -3,
  });
  assert.equal(plan.polyline.points.length, 2);
  nearPoint(plan.polyline.points[0], 13, 0);
  nearPoint(plan.polyline.points[1], 13, 10);
});

test("surface contour inward: inner line ring", () => {
  // first edge travels +x, left normal (0, 1) = inside
  const plan = buildOffsetPlan({
    annotation: surface,
    target: contour0,
    scope: "CONTINUOUS",
    signedDistance: 5,
  });
  assert.equal(plan.kind, "INNER_LINE");
  assert.equal(plan.loops.length, 1);
  nearPoint(plan.loops[0].ring[0], 5, 5);
  nearPoint(plan.loops[0].ring[2], 95, 55);
  assert.equal(plan.previews[0].closed, true);
});

test("surface contour outward: contour replace", () => {
  const plan = buildOffsetPlan({
    annotation: surface,
    target: contour0,
    scope: "CONTINUOUS",
    signedDistance: -5,
  });
  assert.equal(plan.kind, "CONTOUR_REPLACE");
  nearPoint(plan.loops[0].ring[0], -5, -5);
  nearPoint(plan.loops[0].ring[2], 105, 65);
});

test("hole: outside the hole is the matter", () => {
  const target = { source: "CUT", cutIndex: 0, segmentIndex: 0 };
  // first hole edge travels +x at y = 20: left (0, 1) = inside the hole
  const shrink = buildOffsetPlan({
    annotation: surface,
    target,
    scope: "CONTINUOUS",
    signedDistance: 2,
  });
  assert.equal(shrink.kind, "CONTOUR_REPLACE");
  nearPoint(shrink.loops[0].ring[0], 42, 22);
  const around = buildOffsetPlan({
    annotation: surface,
    target,
    scope: "CONTINUOUS",
    signedDistance: -2,
  });
  assert.equal(around.kind, "INNER_LINE");
  nearPoint(around.loops[0].ring[0], 38, 18);
});

test("annotation scope: contour and holes on the same side", () => {
  const plan = buildOffsetPlan({
    annotation: surface,
    target: contour0,
    scope: "ANNOTATION",
    signedDistance: 5,
  });
  assert.equal(plan.kind, "INNER_LINE");
  assert.equal(plan.loops.length, 2);
  // the hole ring grows (toward the matter)
  nearPoint(plan.loops[1].ring[0], 35, 15);
});

test("inward offset larger than the ring is refused", () => {
  const plan = buildOffsetPlan({
    annotation: surface,
    target: contour0,
    scope: "CONTINUOUS",
    signedDistance: 40,
  });
  assert.equal(plan.refused, "TOO_LARGE");
});

test("segment of a surface: ends slide along the neighbors", () => {
  // trapezoid: bottom edge 0 → 1, slanted sides
  const annotation = {
    type: "POLYGON",
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 80, y: 40 },
      { x: 20, y: 40 },
    ],
  };
  const inward = buildOffsetPlan({
    annotation,
    target: contour0,
    scope: "SEGMENT",
    signedDistance: 10,
  });
  assert.equal(inward.kind, "INNER_LINE");
  nearPoint(inward.segment.a, 5, 10);
  nearPoint(inward.segment.b, 95, 10);
  const outward = buildOffsetPlan({
    annotation,
    target: contour0,
    scope: "SEGMENT",
    signedDistance: -10,
  });
  assert.equal(outward.kind, "CONTOUR_REPLACE");
  nearPoint(outward.segment.a, -5, -10);
  nearPoint(outward.segment.b, 105, -10);
  assert.equal(outward.previews[0].points.length, 4);
});

test("segment of a surface: collinear neighbor falls back to perpendicular", () => {
  const annotation = {
    type: "POLYGON",
    points: [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 60 },
      { x: 0, y: 60 },
    ],
  };
  const plan = buildOffsetPlan({
    annotation,
    target: contour0,
    scope: "SEGMENT",
    signedDistance: -10,
  });
  nearPoint(plan.segment.a, 0, -10);
  nearPoint(plan.segment.b, 50, -10);
});

test("arcs are offset concentric", () => {
  // half circle of radius 10 around (10, 0), closed by its diameter
  const annotation = {
    type: "POLYGON",
    points: [
      { x: 0, y: 0, type: "square" },
      { x: 10, y: 10, type: "circle" },
      { x: 20, y: 0, type: "square" },
    ],
  };
  const plan = buildOffsetPlan({
    annotation,
    target: { source: "CONTOUR", segmentIndex: 2 },
    scope: "CONTINUOUS",
    signedDistance: -2,
  });
  assert.ok(!plan.refused);
  const mid = plan.loops[0].ring[1];
  assert.equal(mid.type, "circle");
  near(Math.hypot(mid.x - 10, mid.y), plan.kind === "INNER_LINE" ? 8 : 12);
});
