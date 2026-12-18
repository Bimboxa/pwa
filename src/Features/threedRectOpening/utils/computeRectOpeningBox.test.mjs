import assert from "node:assert/strict";
import test from "node:test";

import computeRectOpeningBox from "./computeRectOpeningBox.js";

const USER_AXES = [
  { key: "X", dir: { x: 1, y: 0, z: 0 } },
  { key: "Y", dir: { x: 0, y: 0, z: 1 } },
  { key: "Z", dir: { x: 0, y: 1, z: 0 } },
];

const near = (a, b) => {
  for (const key of ["x", "y", "z"]) {
    assert.ok(
      Math.abs(a[key] - b[key]) < 1e-9,
      `${key}: ${a[key]} ≠ ${b[key]}`
    );
  }
};

const base = {
  position: { x: 0, y: 1, z: 0 },
  userAxes: USER_AXES,
  width: 2,
  height: 1,
  depth: 0.3,
};

test("wall facing +Z, seen from the front: centred, depth away from the viewer", () => {
  const box = computeRectOpeningBox({
    ...base,
    normal: { x: 0, y: 0, z: 1 },
    viewDirection: { x: 0, y: 0, z: -1 },
  });
  near(box.n, { x: 0, y: 0, z: 1 });
  near(box.u, { x: 1, y: 0, z: 0 });
  near(box.v, { x: 0, y: 1, z: 0 });
  near(box.center, { x: 0, y: 1, z: 0 });
  near(box.corners[0], { x: -1, y: 0.5, z: 0 });
  near(box.corners[2], { x: 1, y: 1.5, z: 0 });
  near(box.backCorners[0], { x: -1, y: 0.5, z: -0.3 });
});

test("the normal is turned towards the viewer", () => {
  const box = computeRectOpeningBox({
    ...base,
    normal: { x: 0, y: 0, z: -1 },
    viewDirection: { x: 0, y: 0, z: -1 },
  });
  near(box.n, { x: 0, y: 0, z: 1 });
});

test("corner anchor: the cursor holds the middle of the depth edge", () => {
  const args = {
    ...base,
    normal: { x: 0, y: 0, z: 1 },
    viewDirection: { x: 0, y: 0, z: -1 },
  };
  const bottomLeft = computeRectOpeningBox({ ...args, anchor: "BOTTOM_LEFT" });
  assert.equal(bottomLeft.depthCentered, true);
  // half the depth in front of the point, half behind
  near(bottomLeft.corners[0], { x: 0, y: 1, z: 0.15 });
  near(bottomLeft.backCorners[0], { x: 0, y: 1, z: -0.15 });
  near(bottomLeft.center, { x: 1, y: 1.5, z: 0.15 });
  const topRight = computeRectOpeningBox({ ...args, anchor: "TOP_RIGHT" });
  near(topRight.corners[2], { x: 0, y: 1, z: 0.15 });
  near(topRight.center, { x: -1, y: 0.5, z: 0.15 });
});

test("centre anchor: the rectangle stays on the plane", () => {
  const box = computeRectOpeningBox({
    ...base,
    normal: { x: 0, y: 0, z: 1 },
    viewDirection: { x: 0, y: 0, z: -1 },
  });
  assert.equal(box.depthCentered, false);
  near(box.center, base.position);
});

test("rotated: the width runs along the vertical", () => {
  const box = computeRectOpeningBox({
    ...base,
    normal: { x: 0, y: 0, z: 1 },
    viewDirection: { x: 0, y: 0, z: -1 },
    rotated: true,
  });
  assert.equal(box.sizeU, 1);
  assert.equal(box.sizeV, 2);
});

test("flat plane seen from above: read like the plan, user X to the right", () => {
  const box = computeRectOpeningBox({
    ...base,
    normal: null,
    viewDirection: { x: 0, y: -1, z: 0 },
  });
  near(box.n, { x: 0, y: 1, z: 0 });
  near(box.v, { x: 0, y: 0, z: -1 });
  near(box.u, { x: 1, y: 0, z: 0 });
  near(box.backCorners[0], { x: -1, y: 0.7, z: 0.5 });
});

test("forced axis overrides the detected face", () => {
  const box = computeRectOpeningBox({
    ...base,
    normal: { x: 0, y: 0, z: 1 },
    normalAxis: "X",
    viewDirection: { x: -1, y: 0, z: 0 },
  });
  near(box.n, { x: 1, y: 0, z: 0 });
  near(box.v, { x: 0, y: 1, z: 0 });
  // u = v × n: to the right for a viewer looking along -X
  near(box.u, { x: 0, y: 0, z: -1 });
});

test("unusable dimensions give no box", () => {
  assert.equal(computeRectOpeningBox({ ...base, depth: 0 }), null);
  assert.equal(computeRectOpeningBox({ ...base, position: null }), null);
});
