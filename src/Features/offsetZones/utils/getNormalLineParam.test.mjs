// Run: node src/Features/offsetZones/utils/getNormalLineParam.test.mjs
import assert from "node:assert/strict";

import getNormalLineParam from "./getNormalLineParam.js";

const near = (a, b) => Math.abs(a - b) < 1e-9;

// line = z axis through the origin; ray along +x at height z = 2
assert.ok(
  near(
    getNormalLineParam({
      origin: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      rayOrigin: { x: -5, y: 0, z: 2 },
      rayDirection: { x: 1, y: 0, z: 0 },
    }),
    2
  )
);

// same ray, passing 1 m beside the line: still abscissa 2
assert.ok(
  near(
    getNormalLineParam({
      origin: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      rayOrigin: { x: -5, y: 1, z: 2 },
      rayDirection: { x: 1, y: 0, z: 0 },
    }),
    2
  )
);

// negative abscissa, line not through the world origin
assert.ok(
  near(
    getNormalLineParam({
      origin: { x: 3, y: 3, z: 1 },
      normal: { x: 0, y: 0, z: 1 },
      rayOrigin: { x: 3, y: -4, z: -0.5 },
      rayDirection: { x: 0, y: 1, z: 0 },
    }),
    -1.5
  )
);

// ray parallel to the line: undetermined
assert.equal(
  getNormalLineParam({
    origin: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
    rayOrigin: { x: 1, y: 0, z: 5 },
    rayDirection: { x: 0, y: 0, z: -1 },
  }),
  null
);

console.log("getNormalLineParam: ok");
