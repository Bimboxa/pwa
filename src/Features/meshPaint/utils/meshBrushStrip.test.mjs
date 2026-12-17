import assert from "node:assert/strict";
import { test } from "node:test";

import { alignEdgeDirection, buildBrushStripRails } from "./meshBrushStrip.js";

const v = (x, y, z) => ({ x, y, z });
const near = (a, b) => Math.abs(a - b) < 1e-9;

test("band of a horizontal edge: offset in the plan, side follows the sign", () => {
  // Edge along +x (local, y up), 0.01 m / px, band 20 px = 0.2 m.
  const points = [v(0, 0, 3), v(4, 0, 3)];
  const left = buildBrushStripRails({
    points,
    meterByPx: 0.01,
    distancePx: 20,
  });
  const right = buildBrushStripRails({
    points,
    meterByPx: 0.01,
    distancePx: -20,
  });
  assert.deepEqual(left.railA, points);
  assert.ok(near(Math.abs(left.railB[0].y), 0.2));
  assert.ok(near(left.railB[0].x, 0) && near(left.railB[1].x, 4));
  assert.ok(left.railB.every((p) => p.z === 3));
  // S flips the side.
  assert.ok(near(left.railB[0].y, -right.railB[0].y));
});

test("band of a sloped edge keeps the altitude of each station", () => {
  const rails = buildBrushStripRails({
    points: [v(0, 0, 0), v(4, 0, 1)],
    meterByPx: 0.01,
    distancePx: 10,
  });
  assert.deepEqual(
    rails.railB.map((p) => p.z),
    [0, 1]
  );
});

test("no band: vertical edge, no width, no scale", () => {
  const vertical = [v(0, 0, 0), v(0, 0, 2.5)];
  assert.equal(
    buildBrushStripRails({ points: vertical, meterByPx: 0.01, distancePx: 10 }),
    null
  );
  const flat = [v(0, 0, 0), v(4, 0, 0)];
  assert.equal(
    buildBrushStripRails({ points: flat, meterByPx: 0.01, distancePx: 0 }),
    null
  );
  assert.equal(
    buildBrushStripRails({ points: flat, meterByPx: 0, distancePx: 10 }),
    null
  );
});

test("alignEdgeDirection: open edges follow the reference chord", () => {
  const reference = [v(0, 0, 0), v(4, 0, 0)];
  const same = [v(0.01, 0, 0), v(3.99, 0, 0)];
  const opposite = [v(3.99, 0, 0), v(0.01, 0, 0)];
  assert.equal(alignEdgeDirection(same, reference), same);
  assert.deepEqual(alignEdgeDirection(opposite, reference), same);
});

test("alignEdgeDirection: closed edges follow the reference winding", () => {
  const ccw = [v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1), v(0, 0, 1)];
  const cw = [...ccw].reverse();
  assert.equal(alignEdgeDirection(ccw, ccw), ccw);
  assert.deepEqual(alignEdgeDirection(cw, ccw), ccw);
});
