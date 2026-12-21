import test from "node:test";
import assert from "node:assert/strict";

import getPitGroupName from "./getPitGroupName.js";

test("rectangular pit: sides sorted, rounded to the centimeter", () => {
  assert.equal(
    getPitGroupName({ lengthM: 1, widthM: 1, depthM: 2 }),
    "Fosse 1m x 1m x ht. 2m"
  );
  assert.equal(
    getPitGroupName({ lengthM: 0.8, widthM: 1.504, depthM: 1.25 }),
    "Fosse 1,5m x 0,8m x ht. 1,25m"
  );
});

test("complex pit: named after its surface", () => {
  assert.equal(
    getPitGroupName({ surfaceM2: 3.5, depthM: 2 }),
    "Fosse 3,5m² x ht. 2m"
  );
});

test("missing dimensions: no group", () => {
  assert.equal(getPitGroupName({ lengthM: 1, widthM: 1, depthM: 0 }), null);
  assert.equal(getPitGroupName({ depthM: 2 }), null);
});
