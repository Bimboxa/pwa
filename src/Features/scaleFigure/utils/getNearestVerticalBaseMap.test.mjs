// npx vite-node src/Features/scaleFigure/utils/getNearestVerticalBaseMap.test.mjs
import assert from "node:assert/strict";

import getNearestVerticalBaseMap from "./getNearestVerticalBaseMap.js";

// angleDeg 0: local +X = world +X, normal = world +Z. 10 m wide, 5 m high.
const make = (id, z, x = 0) => ({
  id,
  orientation: "VERTICAL",
  angleDeg: 0,
  position: { x, y: 0, z },
  meterByPx: 0.01,
  image: { imageSize: { width: 1000, height: 500 } },
});

const front = make("front", 0);
const back = make("back", -6);

// in front of `front`, 2 m away
let hit = getNearestVerticalBaseMap([1, 0, 2], [front, back]);
assert.equal(hit.baseMap.id, "front");
assert.equal(hit.mirrored, false);
assert.ok(Math.abs(hit.distanceM - 2) < 1e-9);
assert.ok(Math.abs(hit.figureNorm.x - 0.6) < 1e-9);

// between the two, closer to `back`, standing in front of it
hit = getNearestVerticalBaseMap([0, 0, -4], [front, back]);
assert.equal(hit.baseMap.id, "back");
assert.equal(hit.mirrored, false);

// behind `back`: mirrored
hit = getNearestVerticalBaseMap([0, 0, -7], [front, back]);
assert.equal(hit.baseMap.id, "back");
assert.equal(hit.mirrored, true);

// a plane right in front but 20 m aside loses against a farther one facing
// the figure
const aside = make("aside", 0.5, 25);
hit = getNearestVerticalBaseMap([0, 0, 3], [aside, front]);
assert.equal(hit.baseMap.id, "front");

// no scale / no candidate
assert.equal(getNearestVerticalBaseMap([0, 0, 0], []), null);
assert.equal(
  getNearestVerticalBaseMap([0, 0, 0], [{ ...front, meterByPx: null }]),
  null
);
assert.equal(getNearestVerticalBaseMap(null, [front]), null);

console.log("getNearestVerticalBaseMap: OK");
