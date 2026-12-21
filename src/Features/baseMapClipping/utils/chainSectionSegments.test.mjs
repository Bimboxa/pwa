import assert from "node:assert/strict";
import test from "node:test";

import chainSectionSegments from "./chainSectionSegments.js";
import splitPolylinesByOverlap from "./splitPolylinesByOverlap.js";

const seg = (ax, ay, bx, by) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by } });

test("closed loop, aligned vertices dropped, duplicates welded", () => {
  const polylines = chainSectionSegments([
    seg(0, 0, 1, 0),
    seg(1, 0, 2, 0), // aligned with the previous one
    seg(2, 0, 2, 1),
    seg(2, 1, 0, 1),
    seg(0, 1, 0, 0),
    seg(0, 0, 0, 1), // same edge again
  ]);
  assert.equal(polylines.length, 1);
  assert.equal(polylines[0].closed, true);
  assert.equal(polylines[0].points.length, 4);
});

test("T junction: three chains sharing one joint", () => {
  const polylines = chainSectionSegments([
    seg(0, 0, 1, 0),
    seg(1, 0, 2, 0),
    seg(1, 0, 1, 1),
  ]);
  assert.equal(polylines.length, 3);
  polylines.forEach((polyline) => {
    assert.equal(polyline.closed, false);
    assert.equal(polyline.points.filter((p) => p.joint === 0).length, 1);
  });
});

test("overlap: the covered portion is split out, crossings ignored", () => {
  const parts = splitPolylinesByOverlap(
    [
      {
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
        ],
        closed: false,
      },
    ],
    [seg(2, 0.001, 4, 0.001), seg(6, -1, 6, 1)]
  );
  assert.deepEqual(
    parts.map((p) => [p.duplicate, p.points[0].x, p.points.at(-1).x]),
    [
      [false, 0, 2],
      [true, 2, 4],
      [false, 4, 10],
    ]
  );
});

test("overlap: untouched and fully covered polylines stay whole", () => {
  const square = {
    points: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    closed: true,
  };
  const [free] = splitPolylinesByOverlap([square], []);
  assert.equal(free.closed, true);
  assert.equal(free.duplicate, false);
  const [covered] = splitPolylinesByOverlap(
    [square],
    [seg(0, 0, 1, 0), seg(1, 0, 1, 1), seg(1, 1, 0, 1), seg(0, 1, 0, 0)]
  );
  assert.equal(covered.closed, true);
  assert.equal(covered.duplicate, true);
});
