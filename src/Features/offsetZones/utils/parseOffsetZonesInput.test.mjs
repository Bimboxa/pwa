// Run: node src/Features/offsetZones/utils/parseOffsetZonesInput.test.mjs
import assert from "node:assert/strict";

import parseOffsetZonesInput from "./parseOffsetZonesInput.js";

// absent → nothing
assert.deepEqual(parseOffsetZonesInput(undefined), { zones: [], warnings: [] });

// not an array → ignored with a warning
assert.equal(parseOffsetZonesInput({}).warnings.length, 1);

// pairs and objects, closing point removed, default offset
{
  const { zones, warnings } = parseOffsetZonesInput([
    {
      label: " Z-07 ",
      offset: -0.4,
      polygon: [
        [0.1, 0.1],
        [0.5, 0.1],
        [0.5, 0.5],
        [0.1, 0.1],
      ],
      holes: [
        [
          { x: 0.2, y: 0.15 },
          { x: 0.3, y: 0.15 },
          { x: 0.3, y: 0.2 },
        ],
      ],
    },
    {
      polygon: [
        [0, 0],
        [1.005, 0],
        [1, 1],
      ],
    },
  ]);
  assert.equal(warnings.length, 0);
  assert.equal(zones.length, 2);
  assert.equal(zones[0].label, "Z-07");
  assert.equal(zones[0].offset, -0.4);
  assert.equal(zones[0].polygon.length, 3);
  assert.equal(zones[0].holes.length, 1);
  assert.equal(zones[1].label, null);
  assert.equal(zones[1].offset, 0);
  // slight overshoot clamped
  assert.equal(zones[1].polygon[1].x, 1);
}

// invalid zones are dropped, the valid one is kept
{
  const { zones, warnings } = parseOffsetZonesInput([
    {
      polygon: [
        [0, 0],
        [1, 0],
      ],
    },
    {
      polygon: [
        [0, 0],
        [300, 0],
        [300, 200],
      ],
    },
    {
      offset: "far",
      polygon: [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
    },
    {
      polygon: [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      holes: [[[0.1, 0.1]]],
    },
  ]);
  assert.equal(zones.length, 1);
  assert.equal(zones[0].holes.length, 0);
  assert.equal(warnings.length, 4);
}

console.log("parseOffsetZonesInput: ok");
