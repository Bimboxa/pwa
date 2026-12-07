// Run: node src/Features/pencil/utils/splitPencilPath.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import splitPencilPath from "./splitPencilPath.js";

const square = (x0, y0, x1, y1) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const host = { id: "A", contour: square(0, 0, 100, 100), cuts: [] };
const xy = (points) => points.map((p) => [p.x, p.y]);

test("a trace fully inside a surface is one inner chain", () => {
  const { pieces, hasInside } = splitPencilPath({
    path: [
      { x: 10, y: 10 },
      { x: 50, y: 20 },
      { x: 90, y: 10 },
    ],
    hosts: [host],
  });
  assert.equal(hasInside, true);
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].hostId, "A");
  assert.equal(pieces[0].points.length, 3);
});

test("a trace fully outside has no inner piece", () => {
  const { pieces, hasInside } = splitPencilPath({
    path: [
      { x: 200, y: 10 },
      { x: 300, y: 10 },
    ],
    hosts: [host],
  });
  assert.equal(hasInside, false);
  assert.deepEqual(
    pieces.map((p) => p.hostId),
    [null]
  );
});

test("a crossing trace is cut at the contour", () => {
  const { pieces } = splitPencilPath({
    path: [
      { x: -50, y: 50 },
      { x: 150, y: 50 },
    ],
    hosts: [host],
  });
  assert.deepEqual(
    pieces.map((p) => p.hostId),
    [null, "A", null]
  );
  assert.deepEqual(xy(pieces[1].points), [
    [0, 50],
    [100, 50],
  ]);
});

test("drawn vertices keep their snap metadata", () => {
  const { pieces } = splitPencilPath({
    path: [
      { x: 0, y: 50, existingPointId: "p1" },
      { x: 50, y: 50 },
    ],
    hosts: [host],
  });
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].hostId, "A");
  assert.equal(pieces[0].points[0].existingPointId, "p1");
});

test("a trace started on the contour and going out leaves no sliver", () => {
  const { pieces, hasInside } = splitPencilPath({
    path: [
      { x: 100, y: 50 },
      { x: 200, y: 50 },
    ],
    hosts: [host],
  });
  assert.equal(hasInside, false);
  assert.equal(pieces.length, 1);
});

test("a closed loop inside ends on its first point", () => {
  const { pieces } = splitPencilPath({
    path: square(20, 20, 60, 60),
    closed: true,
    hosts: [host],
  });
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].hostId, "A");
  assert.deepEqual(xy(pieces[0].points), [
    [20, 20],
    [60, 20],
    [60, 60],
    [20, 60],
    [20, 20],
  ]);
});

test("a closed loop straddling the contour: one inner, one outer chain", () => {
  const { pieces } = splitPencilPath({
    path: square(50, 20, 150, 60),
    closed: true,
    hosts: [host],
  });
  assert.deepEqual(pieces.map((p) => p.hostId).sort(), ["A", null].sort());
  const inner = pieces.find((p) => p.hostId === "A");
  assert.deepEqual(xy(inner.points), [
    [100, 60],
    [50, 60],
    [50, 20],
    [100, 20],
  ]);
  const outer = pieces.find((p) => p.hostId === null);
  assert.deepEqual(xy(outer.points), [
    [100, 20],
    [150, 20],
    [150, 60],
    [100, 60],
  ]);
});

test("a cut interrupts the inner chain", () => {
  const { pieces } = splitPencilPath({
    path: [
      { x: 10, y: 50 },
      { x: 90, y: 50 },
    ],
    hosts: [{ ...host, cuts: [square(40, 40, 60, 60)] }],
  });
  assert.deepEqual(
    pieces.map((p) => p.hostId),
    ["A", null, "A"]
  );
  assert.equal(pieces[0].points[1].onCutEdge, true);
  assert.deepEqual(xy(pieces[2].points), [
    [60, 50],
    [90, 50],
  ]);
});

test("overlapping surfaces: the smallest one owns the piece", () => {
  const { pieces } = splitPencilPath({
    path: [
      { x: 10, y: 50 },
      { x: 90, y: 50 },
    ],
    hosts: [host, { id: "B", contour: square(40, 40, 60, 60), cuts: [] }],
  });
  assert.deepEqual(
    pieces.map((p) => p.hostId),
    ["A", "B", "A"]
  );
});

test("two separate surfaces", () => {
  const { pieces } = splitPencilPath({
    path: [
      { x: 50, y: 50 },
      { x: 250, y: 50 },
    ],
    hosts: [host, { id: "B", contour: square(200, 0, 300, 100), cuts: [] }],
  });
  assert.deepEqual(
    pieces.map((p) => p.hostId),
    ["A", null, "B"]
  );
});

test("a surface drawn against another one is not on it (shared edge)", () => {
  const { pieces, hasInside } = splitPencilPath({
    path: square(100, 20, 180, 60),
    closed: true,
    hosts: [host],
  });
  assert.equal(hasInside, false);
  assert.equal(
    pieces.some((p) => p.onBoundary),
    true
  );
});
