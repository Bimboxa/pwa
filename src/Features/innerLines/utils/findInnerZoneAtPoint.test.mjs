import assert from "node:assert/strict";
import { test } from "node:test";

import findInnerZoneAtPoint from "./findInnerZoneAtPoint.js";

const square = (a, b) => [
  { x: a, y: a },
  { x: b, y: a },
  { x: b, y: b },
  { x: a, y: b },
];
const ring = {
  key: "ring",
  polygons: [{ points: square(0, 100), holes: [square(20, 80)] }],
};
const core = { key: "core", polygons: [{ points: square(20, 80), holes: [] }] };

test("the ring around a loop and the loop are two zones", () => {
  assert.equal(
    findInnerZoneAtPoint([ring, core], { x: 10, y: 50 }).key,
    "ring"
  );
  assert.equal(
    findInnerZoneAtPoint([ring, core], { x: 50, y: 50 }).key,
    "core"
  );
  assert.equal(findInnerZoneAtPoint([ring, core], { x: 150, y: 50 }), null);
});

test("a surface without zones is one face", () => {
  assert.equal(findInnerZoneAtPoint([ring], { x: 10, y: 50 }), null);
  assert.equal(findInnerZoneAtPoint(null, { x: 10, y: 50 }), null);
});
