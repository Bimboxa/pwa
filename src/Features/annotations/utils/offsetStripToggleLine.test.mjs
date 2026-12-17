import assert from "node:assert/strict";
import { test } from "node:test";

import offsetStripToggleLine from "./offsetStripToggleLine.js";

// Closed "8"-like line: 9 control points, 4 S-C-S arcs.
const ARC_RING = [
  { type: "square", x: 565.605, y: 1604.766 },
  { type: "circle", x: 919.935, y: 1722.798 },
  { type: "square", x: 1274.267, y: 1604.767 },
  { type: "circle", x: 1657.45, y: 1718.932 },
  { type: "square", x: 1982.929, y: 1486.657 },
  { type: "circle", x: 1628.615, y: 1250.556 },
  { type: "square", x: 1274.268, y: 1486.655 },
  { type: "circle", x: 919.984, y: 1250.601 },
  { type: "square", x: 565.605, y: 1486.658 },
];

const circumcenter = (a, b, c) => {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  return {
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d,
  };
};
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test("the point types survive the offset, 1:1", () => {
  const offset = offsetStripToggleLine(ARC_RING, -8, true);
  assert.equal(offset.length, ARC_RING.length);
  assert.deepEqual(
    offset.map((p) => p.type),
    ARC_RING.map((p) => p.type)
  );
});

test("an arc is offset into a concentric arc (closed: positive = outward)", () => {
  // top-left arc: points 6 → 7 → 8, bulging outward
  const center = circumcenter(ARC_RING[6], ARC_RING[7], ARC_RING[8]);
  const radius = dist(center, ARC_RING[7]);
  const outward = offsetStripToggleLine(ARC_RING, 10, true);
  const inward = offsetStripToggleLine(ARC_RING, -10, true);
  assert.ok(Math.abs(dist(center, outward[7]) - (radius + 10)) < 1e-6);
  assert.ok(Math.abs(dist(center, inward[7]) - (radius - 10)) < 1e-6);
});

test("the drawing direction does not change the outward convention", () => {
  const reversed = [...ARC_RING].reverse();
  const center = circumcenter(reversed[0], reversed[1], reversed[2]);
  const radius = dist(center, reversed[1]);
  const outward = offsetStripToggleLine(reversed, 10, true);
  assert.ok(Math.abs(dist(center, outward[1]) - (radius + 10)) < 1e-6);
});

test("POLYLINE → side A → side B → POLYLINE comes back to the start", () => {
  const W = 20;
  const sideA = offsetStripToggleLine(ARC_RING, -W / 2, true);
  const sideB = offsetStripToggleLine(sideA, W, true);
  const back = offsetStripToggleLine(sideB, -W / 2, true);
  back.forEach((p, i) => {
    assert.ok(dist(p, ARC_RING[i]) < 0.5, `point ${i} drifted`);
    assert.equal(p.type, ARC_RING[i].type);
  });
});

test("open line with an arc: positive = left of travel, types kept", () => {
  const line = [
    { x: 0, y: 0, type: "square" },
    { x: 10, y: 10, type: "circle" },
    { x: 20, y: 0, type: "square" },
    { x: 40, y: 0, type: "square" },
  ];
  const offset = offsetStripToggleLine(line, 2, false);
  assert.deepEqual(
    offset.map((p) => p.type),
    ["square", "circle", "square", "square"]
  );
  // arc centre (10, 0), radius 10; left of travel at the apex is +y
  assert.ok(Math.abs(offset[1].x - 10) < 1e-9);
  assert.ok(Math.abs(offset[1].y - 12) < 1e-9);
});

test("a straight closed ring keeps the exact miter offset", () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  const offset = offsetStripToggleLine(square, 2, true);
  assert.deepEqual(
    offset.map(({ x, y }) => ({ x, y })),
    [
      { x: -2, y: -2 },
      { x: 12, y: -2 },
      { x: 12, y: 12 },
      { x: -2, y: 12 },
    ]
  );
});

test("an inward offset that does not fit returns null", () => {
  assert.equal(offsetStripToggleLine(ARC_RING, -400, true), null);
});
