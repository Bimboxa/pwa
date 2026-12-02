// Run: node src/Features/offsetZones/utils/resolveOffsetZoneId.test.mjs
import assert from "node:assert/strict";

import resolveOffsetZoneId, { isPointInZone } from "./resolveOffsetZoneId.js";

const square = (x0, y0, size) => [
  { x: x0, y: y0 },
  { x: x0 + size, y: y0 },
  { x: x0 + size, y: y0 + size },
  { x: x0, y: y0 + size },
];

const big = { id: "big", outer: square(0, 0, 10) };
const small = { id: "small", outer: square(2, 2, 4) };
const holed = {
  id: "holed",
  outer: square(0, 0, 10),
  holes: [square(4, 4, 2)],
};

// point test, holes excluded
assert.equal(isPointInZone({ x: 1, y: 1 }, holed), true);
assert.equal(isPointInZone({ x: 5, y: 5 }, holed), false);
assert.equal(isPointInZone({ x: 11, y: 5 }, holed), false);

// no zone, no vertex
assert.equal(resolveOffsetZoneId([{ x: 1, y: 1 }], []), null);
assert.equal(resolveOffsetZoneId([], [big]), null);

// majority: 2 of 3 inside
assert.equal(
  resolveOffsetZoneId(
    [
      { x: 1, y: 1 },
      { x: 9, y: 9 },
      { x: 20, y: 20 },
    ],
    [big]
  ),
  "big"
);

// exactly half is not a majority
assert.equal(
  resolveOffsetZoneId(
    [
      { x: 1, y: 1 },
      { x: 20, y: 20 },
    ],
    [big]
  ),
  null
);

// a vertex in a hole is outside
assert.equal(resolveOffsetZoneId([{ x: 5, y: 5 }], [holed]), null);

// nested zones: the smallest wins
assert.equal(resolveOffsetZoneId([{ x: 3, y: 3 }], [big, small]), "small");
assert.equal(resolveOffsetZoneId([{ x: 8, y: 8 }], [big, small]), "big");

console.log("resolveOffsetZoneId: ok");
