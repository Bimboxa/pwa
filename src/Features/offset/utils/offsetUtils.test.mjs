import assert from "node:assert/strict";
import { test } from "node:test";

import buildOffsetPlan from "./buildOffsetPlan.js";
import getOffsetPieces, {
  getOffsetScopePaths,
  getSignedDistanceToPiece,
  pickOffsetPiece,
} from "./getOffsetPieces.js";
import {
  appendToOffsetBuffer,
  formatOffsetDistance,
  parseOffsetDistance,
  sanitizeOffsetBuffer,
} from "./offsetBuffer.js";

const surface = {
  type: "POLYGON",
  points: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 60 },
    { x: 0, y: 60 },
  ],
  cuts: [
    {
      points: [
        { x: 40, y: 20 },
        { x: 60, y: 20 },
        { x: 60, y: 40 },
        { x: 40, y: 40 },
      ],
    },
  ],
};

test("pieces: contour and cut segments, closing ones included", () => {
  const pieces = getOffsetPieces(surface);
  assert.equal(pieces.length, 8);
  assert.equal(pieces[3].segmentIndex, 3);
  assert.deepEqual(pieces[3].b, { x: 0, y: 0 });
  assert.equal(pieces[4].source, "CUT");
  assert.equal(pieces[4].cutIndex, 0);
});

test("pieces: an arc is one piece", () => {
  const pieces = getOffsetPieces({
    type: "POLYLINE",
    points: [
      { x: -10, y: 0 },
      { x: 0, y: 0, type: "square" },
      { x: 10, y: 10, type: "circle" },
      { x: 20, y: 0, type: "square" },
    ],
  });
  assert.equal(pieces.length, 2);
  assert.equal(pieces[1].span, 2);
  assert.equal(pieces[1].segmentIndex, 1);
  assert.ok(pieces[1].path.length > 3);
});

test("pick: nearest piece within the tolerance", () => {
  const pieces = getOffsetPieces(surface);
  const hit = pickOffsetPiece(pieces, { x: 50, y: 2 }, 5);
  assert.equal(hit.piece.segmentIndex, 0);
  assert.equal(hit.piece.source, "CONTOUR");
  assert.equal(pickOffsetPiece(pieces, { x: 50, y: 10 }, 5), null);
});

test("scope paths", () => {
  const pieces = getOffsetPieces(surface);
  assert.equal(getOffsetScopePaths(surface, pieces[0], "SEGMENT").length, 1);
  const loop = getOffsetScopePaths(surface, pieces[5], "CONTINUOUS");
  assert.equal(loop.length, 1);
  assert.equal(loop[0].points[0].x, 40);
  assert.equal(getOffsetScopePaths(surface, pieces[0], "ANNOTATION").length, 2);
});

test("buffer", () => {
  assert.equal(appendToOffsetBuffer("", ","), "0.");
  assert.equal(appendToOffsetBuffer("1.5", "."), "1.5");
  assert.equal(appendToOffsetBuffer("1", "a"), "1");
  assert.equal(sanitizeOffsetBuffer("0,25 m"), "0.25");
  assert.equal(parseOffsetDistance("0.25"), 0.25);
  assert.equal(parseOffsetDistance(""), null);
  assert.equal(parseOffsetDistance("0"), null);
  assert.equal(formatOffsetDistance(1.23456), "1.235 m");
});

test("the distance to an arc piece is radial, and gives an offset under the cursor", () => {
  // circle of radius 200 around (500, 500)
  const disc = {
    type: "POLYGON",
    points: [
      { x: 700, y: 500, type: "square" },
      { x: 500, y: 300, type: "circle" },
      { x: 300, y: 500, type: "square" },
      { x: 500, y: 700, type: "circle" },
    ],
  };
  const pieces = getOffsetPieces(disc);
  assert.equal(pieces.length, 2);
  for (const piece of pieces) {
    for (const radius of [150, 260]) {
      // a cursor at 45°, far from the perpendicular of the chord
      const cursor = {
        x: 500 + radius * Math.SQRT1_2,
        y: 500 + radius * Math.SQRT1_2,
      };
      const signed = getSignedDistanceToPiece(cursor, piece);
      assert.ok(Math.abs(Math.abs(signed) - Math.abs(radius - 200)) < 1e-6);
      const plan = buildOffsetPlan({
        annotation: disc,
        target: { source: piece.source, segmentIndex: piece.segmentIndex },
        scope: "CONTINUOUS",
        signedDistance: signed,
      });
      assert.equal(plan.refused, undefined);
      assert.equal(plan.kind, radius < 200 ? "INNER_LINE" : "CONTOUR_REPLACE");
      for (const p of plan.loops[0].ring) {
        assert.ok(Math.abs(Math.hypot(p.x - 500, p.y - 500) - radius) < 1e-6);
      }
    }
  }
});

test("the distance to a straight piece is signed on the left of travel", () => {
  const piece = getOffsetPieces(surface)[0]; // (0, 0) → (100, 0)
  assert.equal(getSignedDistanceToPiece({ x: 30, y: 12 }, piece), 12);
  assert.equal(getSignedDistanceToPiece({ x: 30, y: -5 }, piece), -5);
});
