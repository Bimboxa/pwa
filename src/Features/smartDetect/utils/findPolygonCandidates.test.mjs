import assert from "node:assert/strict";
import { test } from "node:test";

import findPolygonCandidates from "./findPolygonCandidates.js";

// 1 cm on a plan at ~1.5 cm / px
const TOLERANCE = 0.677;

const ring = (points) =>
  points.map((p, i) => {
    const q = points[(i + 1) % points.length];
    return { a: { x: p[0], y: p[1] }, b: { x: q[0], y: q[1] } };
  });
const line = ([a, b]) => ({ a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] } });

// A closed frame crossed by a T of three wall bands: the top of the frame
// (above the two horizontal bands) is one zone.
const FRAME = ring([
  [2299.13, 1680.072],
  [2380.273, 1680.072],
  [2380.273, 1752.076],
  [2299.13, 1752.076],
]);
const BAND_LEFT = ring([
  [2222.816, 1704.333],
  [2324.961, 1704.106],
  [2324.991, 1717.649],
  [2222.846, 1717.876],
]);
const BAND_RIGHT = ring([
  [2324.958, 1701.614],
  [2409.637, 1701.614],
  [2409.637, 1715.157],
  [2324.958, 1715.157],
]);
const BAND_DOWN = ring([
  [2324.973, 1714.48],
  [2347.997, 1714.48],
  [2347.997, 1772.22],
  [2324.973, 1772.22],
]);
const WALLS = [...FRAME, ...BAND_LEFT, ...BAND_RIGHT, ...BAND_DOWN];
const MOUSE = { x: 2311.1, y: 1690.2 };
// bottom of the top zone: the upper edge of the bands
const ZONE_MAX_Y = 1704.2;

function pointInRing(point, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i];
    const b = r[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

function area(r) {
  let s = 0;
  for (let i = 0; i < r.length - 1; i++)
    s += r[i].x * r[i + 1].y - r[i + 1].x * r[i].y;
  return Math.abs(s / 2);
}

// The smallest loop around the mouse, as detectPolygonFromAnnotations picks it.
function zoneAtMouse(segments) {
  const rings = findPolygonCandidates(segments, TOLERANCE).filter((r) =>
    pointInRing(MOUSE, r)
  );
  rings.sort((p, q) => area(p) - area(q));
  return rings[0];
}

function assertTopZone(zone) {
  assert.ok(zone, "a zone is found around the mouse");
  const maxY = Math.max(...zone.map((p) => p.y));
  assert.ok(maxY <= ZONE_MAX_Y, `zone goes through a band (max y ${maxY})`);
}

test("zone bounded by wall bands", () => {
  assertTopZone(zoneAtMouse(WALLS));
});

// Lines of the base map running about one tolerance away from the band
// edges: the welded nodes used to leave an unsplit crossing and the zone
// was fused with the band below it.
test("near-coincident lines crossing a band edge do not open the zone", () => {
  const vectors = [
    [
      [2100.055, 1703.809],
      [2324.29, 1704.986],
    ],
    [
      [2324.538, 1704.594],
      [2324.96, 1700.905],
    ],
    [
      [2325.619, 1700.934],
      [2499.683, 1702.516],
    ],
    [
      [2100.652, 1718.351],
      [2324.541, 1718.626],
    ],
    [
      [2325.104, 1717.097],
      [2325.694, 1900.15],
    ],
    [
      [2347.842, 1900.958],
      [2348.921, 1715.783],
    ],
    [
      [2347.964, 1716.043],
      [2500.861, 1716.138],
    ],
  ].map(line);
  assertTopZone(zoneAtMouse([...WALLS, ...vectors]));
});

// A line welded at both ends onto a band edge that is itself split in
// between: two overlapping edges leave the same node in the same direction.
test("line overlapping a split band edge does not open the zone", () => {
  const vectors = [
    [
      [2324.51, 1703.69],
      [2326.46, 1700.15],
    ],
    [
      [2324.84, 1701.86],
      [2501.17, 1702.32],
    ],
    [
      [2099.52, 1719.37],
      [2323.68, 1719.04],
    ],
    [
      [2349.45, 1899.63],
      [2348.71, 1716.51],
    ],
    [
      [2347.32, 1714.59],
      [2499.78, 1715.08],
    ],
  ].map(line);
  assertTopZone(zoneAtMouse([...WALLS, ...vectors]));
});

test("two loops pinched at a vertex stay two simple loops", () => {
  const segments = [
    ...ring([
      [0, 0],
      [10, 0],
      [10, 10],
    ]),
    ...ring([
      [10, 10],
      [20, 10],
      [20, 20],
    ]),
  ];
  const rings = findPolygonCandidates(segments, 0.5);
  assert.equal(rings.length, 2);
  for (const r of rings) assert.equal(r.length, 4);
});
