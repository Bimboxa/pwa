import assert from "node:assert/strict";
import test from "node:test";

import buildStripPreviewRails from "./buildStripPreviewRails.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≉ ${b}`);

test("positive distance puts the band on the left of travel (image frame, y down)", () => {
  // Travelling +x: the left normal (-uy, ux) is (0, 1).
  const rails = buildStripPreviewRails({
    points: [
      { x: 0, y: 0, offset: 0 },
      { x: 100, y: 0, offset: 0 },
    ],
    distancePx: 10,
  });
  near(rails.railB[0].x, 0);
  near(rails.railB[0].y, 10);
  near(rails.railB[1].x, 100);
  near(rails.railB[1].y, 10);
});

test("flipping the orientation mirrors the band", () => {
  const points = [
    { x: 0, y: 0, offset: 0 },
    { x: 100, y: 0, offset: 0 },
  ];
  const a = buildStripPreviewRails({ points, distancePx: 10 });
  const b = buildStripPreviewRails({ points, distancePx: -10 });
  near(a.railB[0].y, -b.railB[0].y);
});

test("each offset point takes the altitude of its station", () => {
  const rails = buildStripPreviewRails({
    points: [
      { x: 0, y: 0, offset: 0 },
      { x: 100, y: 0, offset: 1.5 },
      { x: 100, y: 100, offset: 3 },
    ],
    distancePx: 10,
  });
  assert.equal(rails.railA.length, 3);
  assert.deepEqual(
    rails.railB.map((p) => p.offset),
    [0, 1.5, 3]
  );
  // Mitered corner.
  near(rails.railB[1].x, 90);
  near(rails.railB[1].y, 10);
});

test("a vertical segment (same plan position) is merged", () => {
  const rails = buildStripPreviewRails({
    points: [
      { x: 0, y: 0, offset: 0 },
      { x: 100, y: 0, offset: 0 },
      { x: 100, y: 0, offset: 2 },
      { x: 200, y: 0, offset: 2 },
    ],
    distancePx: 10,
  });
  assert.equal(rails.railA.length, 3);
  assert.deepEqual(
    rails.railA.map((p) => p.offset),
    [0, 0, 2]
  );
});

test("no band without two plan positions or without width", () => {
  assert.equal(
    buildStripPreviewRails({
      points: [
        { x: 0, y: 0, offset: 0 },
        { x: 0, y: 0, offset: 2 },
      ],
      distancePx: 10,
    }),
    null
  );
  assert.equal(
    buildStripPreviewRails({
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      distancePx: 0,
    }),
    null
  );
});
