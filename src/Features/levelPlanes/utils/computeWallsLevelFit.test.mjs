// Run: node src/Features/levelPlanes/utils/computeWallsLevelFit.test.mjs
import assert from "node:assert/strict";

import computeWallsLevelFit, {
  isPointInLevelPlane,
} from "./computeWallsLevelFit.js";

const square = (x0, y0, size) => [
  { x: x0, y: y0 },
  { x: x0 + size, y: y0 },
  { x: x0 + size, y: y0 + size },
  { x: x0, y: y0 + size },
];

// flat planes carry `z`; the sloped one rises 1 m every 100 px along x
const getPlaneZAt = (plane, point) =>
  plane.slope ? plane.z + (point.x / 100) * plane.slope : plane.z;

const wall = (id, points, props = {}) => ({
  id,
  offsetZ: 0,
  height: 2.5,
  points: points.map(([x, y], i) => ({ id: `${id}-${i}`, x, y })),
  ...props,
});

// outline counts as inside, holes are excluded
{
  const plane = { outer: square(0, 0, 100), holes: [square(40, 40, 20)] };
  assert.equal(isPointInLevelPlane({ x: 10, y: 10 }, plane), true);
  assert.equal(isPointInLevelPlane({ x: 50, y: 50 }, plane), false);
  assert.equal(isPointInLevelPlane({ x: 100.5, y: 50 }, plane, 1), true);
  assert.equal(isPointInLevelPlane({ x: 103, y: 50 }, plane, 1), false);
}

// surface only: the wall stands on it and keeps its height
{
  const { updates } = computeWallsLevelFit({
    walls: [
      wall("w", [
        [10, 10],
        [90, 10],
      ]),
    ],
    planes: [{ id: "s", kind: "SURFACE", outer: square(0, 0, 100), z: 0.2 }],
    getPlaneZAt,
  });
  assert.deepEqual(updates, [
    {
      wallId: "w",
      offsetsByPointId: {
        "w-0": { offsetBottom: 0.2, offsetTop: 0.2 },
        "w-1": { offsetBottom: 0.2, offsetTop: 0.2 },
      },
    },
  ]);
}

// surface + underside: foot and head; a vertex outside is left untouched
{
  const { updates, fittedVertexCount } = computeWallsLevelFit({
    walls: [
      wall("w", [
        [10, 10],
        [150, 10],
      ]),
    ],
    planes: [
      { id: "s", kind: "SURFACE", outer: square(0, 0, 100), z: 0.1 },
      { id: "u", kind: "UNDERSIDE", outer: square(0, 0, 100), z: 2.8 },
    ],
    getPlaneZAt,
  });
  assert.equal(fittedVertexCount, 1);
  assert.deepEqual(updates[0].offsetsByPointId, {
    "w-0": { offsetBottom: 0.1, offsetTop: 0.3 },
  });
}

// sloped underside: per-vertex heads
{
  const { updates } = computeWallsLevelFit({
    walls: [
      wall("w", [
        [0, 10],
        [100, 10],
      ]),
    ],
    planes: [
      {
        id: "u",
        kind: "UNDERSIDE",
        outer: square(0, 0, 100),
        z: 3,
        slope: 1,
      },
    ],
    getPlaneZAt,
  });
  assert.deepEqual(updates[0].offsetsByPointId, {
    "w-0": { offsetBottom: 0, offsetTop: 0.5 },
    "w-1": { offsetBottom: 0, offsetTop: 1.5 },
  });
}

// a segment over a change of slope (flat plane then sloped plane, no vertex
// at the joint) and a wall half outside are reported as approximate
{
  const result = computeWallsLevelFit({
    walls: [
      wall("over", [
        [50, 10],
        [150, 10],
      ]),
      wall("half", [
        [10, 10],
        [300, 10],
      ]),
      wall("exact", [
        [110, 10],
        [190, 10],
      ]),
    ],
    planes: [
      { id: "flat", kind: "UNDERSIDE", outer: square(0, 0, 100), z: 3 },
      {
        id: "sloped",
        kind: "UNDERSIDE",
        outer: [
          { x: 100, y: 0 },
          { x: 200, y: 0 },
          { x: 200, y: 100 },
          { x: 100, y: 100 },
        ],
        z: 2,
        slope: 1,
      },
    ],
    getPlaneZAt,
  });
  assert.deepEqual(result.approxWallIds, ["over", "half"]);
}

// stacked levels: nearest surface for the foot, lowest underside above it
{
  const { updates } = computeWallsLevelFit({
    walls: [wall("w", [[10, 10]], { offsetZ: 3 })],
    planes: [
      { id: "s0", kind: "SURFACE", outer: square(0, 0, 100), z: 0 },
      { id: "s1", kind: "SURFACE", outer: square(0, 0, 100), z: 3.2 },
      { id: "u0", kind: "UNDERSIDE", outer: square(0, 0, 100), z: 2.9 },
      { id: "u1", kind: "UNDERSIDE", outer: square(0, 0, 100), z: 6 },
    ],
    getPlaneZAt,
  });
  assert.deepEqual(updates[0].offsetsByPointId, {
    "w-0": { offsetBottom: 0.2, offsetTop: 0.5 },
  });
}

// already fitted: nothing to write
{
  const fitted = wall("w", [[10, 10]]);
  fitted.points[0].offsetBottom = 0.2;
  fitted.points[0].offsetTop = 0.2;
  const result = computeWallsLevelFit({
    walls: [fitted],
    planes: [{ id: "s", kind: "SURFACE", outer: square(0, 0, 100), z: 0.2 }],
    getPlaneZAt,
  });
  assert.equal(result.fittedWallCount, 0);
}

console.log("computeWallsLevelFit: ok");
