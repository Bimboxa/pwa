import assert from "node:assert/strict";
import { test } from "node:test";

import buildOffsetPlan from "./buildOffsetPlan.js";
import getInnerLineChain from "./getInnerLineChain.js";
import getOffsetPieces, { getOffsetScopePaths } from "./getOffsetPieces.js";

const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} vs ${expected}`);

// 100 x 100 square with an inner 60 x 60 loop (i1..i4) and one line across
// (a on the contour's bottom edge → e, a free inner point).
const surface = {
  type: "POLYGON",
  points: [
    { id: "p1", x: 0, y: 0 },
    { id: "p2", x: 100, y: 0 },
    { id: "p3", x: 100, y: 100 },
    { id: "p4", x: 0, y: 100 },
  ],
  innerPoints: [
    { id: "i1", x: 20, y: 20 },
    { id: "i2", x: 80, y: 20 },
    { id: "i3", x: 80, y: 80 },
    { id: "i4", x: 20, y: 80 },
    { id: "e", x: 10, y: 50 },
  ],
  innerLines: [
    { id: "l0", points: [{ pointId: "i1" }, { pointId: "i2" }] },
    { id: "l1", points: [{ pointId: "i2" }, { pointId: "i3" }] },
    { id: "l2", points: [{ pointId: "i4" }, { pointId: "i3" }] },
    { id: "l3", points: [{ pointId: "i4" }, { pointId: "i1" }] },
    { id: "l4", points: [{ pointId: "p1" }, { pointId: "e" }] },
  ],
};

test("inner lines are pieces", () => {
  const inner = getOffsetPieces(surface).filter((p) => p.source === "INNER");
  assert.equal(inner.length, 5);
  assert.deepEqual(inner[1].a, { x: 80, y: 20 });
});

test("chain: closed loop whatever the direction of its lines", () => {
  const chain = getInnerLineChain(surface, 0);
  assert.equal(chain.closed, true);
  assert.equal(chain.points.length, 4);
  assert.deepEqual(chain.points[0], { x: 20, y: 20 });
  assert.deepEqual(chain.points[1], { x: 80, y: 20 });
  const open = getInnerLineChain(surface, 4);
  assert.equal(open.closed, false);
  assert.equal(open.points.length, 2);
  const paths = getOffsetScopePaths(
    surface,
    { source: "INNER", segmentIndex: 2, path: [] },
    "CONTINUOUS"
  );
  assert.equal(paths[0].closed, true);
});

test("offset of the inner loop, both sides", () => {
  const target = { source: "INNER", segmentIndex: 0 };
  const inward = buildOffsetPlan({
    annotation: surface,
    target,
    scope: "CONTINUOUS",
    signedDistance: 10,
  });
  assert.equal(inward.kind, "INNER_LINE");
  assert.equal(inward.paths[0].closed, true);
  const xs = inward.paths[0].points.map((p) => p.x);
  const ys = inward.paths[0].points.map((p) => p.y);
  // i1 → i2 travels +x: its left (y down frame) is +y, the inside
  near(Math.min(...xs), 30);
  near(Math.max(...xs), 70);
  near(Math.min(...ys), 30);
  const outward = buildOffsetPlan({
    annotation: surface,
    target,
    scope: "ANNOTATION",
    signedDistance: -10,
  });
  near(Math.min(...outward.paths[0].points.map((p) => p.x)), 10);
  const tooFar = buildOffsetPlan({
    annotation: surface,
    target,
    scope: "CONTINUOUS",
    signedDistance: -30,
  });
  assert.equal(tooFar.refused, "OUTSIDE");
  const collapsed = buildOffsetPlan({
    annotation: surface,
    target,
    scope: "CONTINUOUS",
    signedDistance: 40,
  });
  assert.equal(collapsed.refused, "TOO_LARGE");
});

test("offset of one inner line", () => {
  const plan = buildOffsetPlan({
    annotation: surface,
    target: { source: "INNER", segmentIndex: 0 },
    scope: "SEGMENT",
    signedDistance: 5,
  });
  assert.deepEqual(plan.paths, [
    {
      points: [
        { x: 20, y: 25 },
        { x: 80, y: 25 },
      ],
      closed: false,
    },
  ]);
});
