import test from "node:test";
import assert from "node:assert/strict";

import fitLayoutLineToContour from "./fitLayoutLineToContour.js";

const square = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];
const near = (a, b) => Math.abs(a - b) < 1e-6;

test("extends both ends to the outer contour", () => {
  const out = fitLayoutLineToContour({
    points: [
      { x: 2, y: 5 },
      { x: 7, y: 5 },
    ],
    outerRing: square,
  });
  assert.ok(near(out[0].x, 0) && near(out[0].y, 5));
  assert.ok(near(out[1].x, 10) && near(out[1].y, 5));
});

test("shortens an end lying outside", () => {
  const out = fitLayoutLineToContour({
    points: [
      { x: 0, y: 5 },
      { x: 13, y: 5, pointId: "b" },
    ],
    outerRing: square,
  });
  assert.ok(near(out[1].x, 10));
  assert.equal(out[1].pointId, "b");
  assert.ok(near(out[0].x, 0));
});

test("oblique line and unusable input", () => {
  const out = fitLayoutLineToContour({
    points: [
      { x: 4, y: 4 },
      { x: 6, y: 6 },
    ],
    outerRing: square,
  });
  assert.ok(near(out[0].x, 0) && near(out[0].y, 0));
  assert.ok(near(out[1].x, 10) && near(out[1].y, 10));
  const pts = [{ x: 1, y: 1 }];
  assert.equal(fitLayoutLineToContour({ points: pts, outerRing: square }), pts);
});
