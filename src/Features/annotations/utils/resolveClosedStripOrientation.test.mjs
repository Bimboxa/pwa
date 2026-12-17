import assert from "node:assert/strict";
import { test } from "node:test";

import offsetPolygon from "../../geometry/utils/offsetPolygon.js";
import resolveClosedStripOrientation from "./resolveClosedStripOrientation.js";

const WIDTH = 20;

// Screen space (y down), drawn TL → BL → BR → TR.
const SQUARE = [
  { x: 100, y: 100 },
  { x: 100, y: 300 },
  { x: 300, y: 300 },
  { x: 300, y: 100 },
];
const reversed = (pts) => [...pts].reverse();

function isInside(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

// Probe at mid-width of the OPEN band on the first segment: left of travel
// (normal (-uy, ux)) for a positive orientation.
function getOpenBandProbe(points, orientation) {
  const [a, b] = points;
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / l;
  const uy = (b.y - a.y) / l;
  const d = (WIDTH / 2) * orientation;
  return { x: (a.x + b.x) / 2 - uy * d, y: (a.y + b.y) / 2 + ux * d };
}

// The closed band is the area between the ring and its offset ring.
function isInClosedBand(p, points, orientation) {
  const offsetRing = offsetPolygon(points, WIDTH * orientation);
  return isInside(p, points) !== isInside(p, offsetRing);
}

for (const [name, ring] of [
  ["TL → BL → BR → TR", SQUARE],
  ["TL → TR → BR → BL", reversed(SQUARE)],
]) {
  for (const orientation of [1, -1]) {
    test(`closing keeps the band side — ${name}, orientation ${orientation}`, () => {
      const probe = getOpenBandProbe(ring, orientation);
      const closed = resolveClosedStripOrientation(ring, orientation);
      assert.ok(isInClosedBand(probe, ring, closed));
      assert.ok(!isInClosedBand(probe, ring, -closed));
    });

    test(`reopening restores the orientation — ${name}, orientation ${orientation}`, () => {
      const closed = resolveClosedStripOrientation(ring, orientation);
      assert.equal(resolveClosedStripOrientation(ring, closed), orientation);
    });
  }
}

test("the two drawing directions resolve to opposite orientations", () => {
  assert.equal(
    resolveClosedStripOrientation(SQUARE, 1),
    -resolveClosedStripOrientation(reversed(SQUARE), 1)
  );
});

test("an arc decides the direction of a ring whose chords are collinear", () => {
  // Two square points joined by two arcs: the chord polygon has no area, only
  // the expanded arcs tell the drawing direction.
  const lens = [
    { type: "square", x: 100, y: 200 },
    { type: "circle", x: 200, y: 260 },
    { type: "square", x: 300, y: 200 },
    { type: "circle", x: 200, y: 140 },
  ];
  assert.equal(
    resolveClosedStripOrientation(lens, 1),
    -resolveClosedStripOrientation(reversed(lens), 1)
  );
});

test("degenerate rings keep the orientation", () => {
  assert.equal(resolveClosedStripOrientation(null, -1), -1);
  assert.equal(resolveClosedStripOrientation(SQUARE.slice(0, 2), -1), -1);
  const flat = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 20, y: 0 },
  ];
  assert.equal(resolveClosedStripOrientation(flat, -1), -1);
});
