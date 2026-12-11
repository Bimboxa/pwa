import assert from "node:assert/strict";
import { test } from "node:test";

import getOffsetPieces, {
  getOffsetScopePaths,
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
