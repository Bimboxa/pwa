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
  assert.equal(updates.length, 1);
  assert.equal(updates[0].wallId, "w");
  assert.equal(updates[0].pieces.length, 1);
  assert.deepEqual(updates[0].offsetsByPointId, {
    "w-0": { offsetBottom: 0.2, offsetTop: 0.2 },
    "w-1": { offsetBottom: 0.2, offsetTop: 0.2 },
  });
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
// at the joint) is reported as approximate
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
  assert.deepEqual(result.approxWallIds, ["over"]);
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

// underside only (no surface under the wall): the foot is left as it is,
// only the head moves
{
  const { updates } = computeWallsLevelFit({
    walls: [
      {
        id: "w",
        offsetZ: 0.2,
        height: 2.5,
        points: [
          { id: "a", x: 10, y: 10, offsetBottom: 0.3, offsetTop: 0 },
          { id: "b", x: 90, y: 10, offsetBottom: -0.1, offsetTop: 0.4 },
        ],
      },
    ],
    planes: [{ id: "u", kind: "UNDERSIDE", outer: square(0, 0, 100), z: 3 }],
    getPlaneZAt,
  });
  assert.deepEqual(updates[0].offsetsByPointId, {
    a: { offsetBottom: 0.3, offsetTop: 0.3 },
    b: { offsetBottom: -0.1, offsetTop: 0.3 },
  });
}

// step: a wall running under two undersides at two heights, with a vertex at
// their joint, is cut there — each piece at its height
{
  const right = [
    { x: 100, y: 0 },
    { x: 200, y: 0 },
    { x: 200, y: 100 },
    { x: 100, y: 100 },
  ];
  const planes = [
    { id: "low", kind: "UNDERSIDE", outer: square(0, 0, 100), z: 3 },
    { id: "high", kind: "UNDERSIDE", outer: right, z: 4 },
  ];
  const stepped = wall("w", [
    [10, 50],
    [100, 50],
    [190, 50],
  ]);
  stepped.points[1]._inserted = true;
  const { updates, splitCount } = computeWallsLevelFit({
    walls: [stepped],
    planes,
    getPlaneZAt,
  });
  assert.equal(splitCount, 1);
  assert.deepEqual(
    updates[0].pieces.map((piece) =>
      piece.map((v) => [v.id, v.offsetTop, v.inserted])
    ),
    [
      [
        ["w-0", 0.5, false],
        ["w-1", 0.5, true],
      ],
      [
        ["w-1", 1.5, true],
        ["w-2", 1.5, false],
      ],
    ]
  );

  // a wall leaving its plane: cut on the outline, the outside left as it is
  const leaving = wall("w", [
    [150, 50],
    [200, 50],
    [300, 50],
  ]);
  const out = computeWallsLevelFit({ walls: [leaving], planes, getPlaneZAt });
  assert.deepEqual(
    out.updates[0].pieces.map((piece) => piece.map((v) => v.offsetTop)),
    [
      [1.5, 1.5],
      [0, 0],
    ]
  );

  // closed ring over the two planes: opened on its first step, two pieces,
  // back to that step
  const ring = wall(
    "r",
    [
      [50, 20],
      [100, 20],
      [150, 20],
      [150, 80],
      [100, 80],
      [50, 80],
    ],
    { closeLine: true }
  );
  const closed = computeWallsLevelFit({ walls: [ring], planes, getPlaneZAt });
  assert.equal(closed.updates[0].closed, false);
  assert.deepEqual(
    closed.updates[0].pieces.map((piece) =>
      piece.map((v) => `${v.id}:${v.offsetTop}`)
    ),
    [
      ["r-1:1.5", "r-2:1.5", "r-3:1.5", "r-4:1.5"],
      ["r-4:0.5", "r-5:0.5", "r-0:0.5", "r-1:0.5"],
    ]
  );
}

// an added vertex the fitted wall runs straight through is dropped
{
  const straight = wall("w", [
    [10, 50],
    [50, 50],
    [90, 50],
  ]);
  straight.points[1]._inserted = true;
  const { updates } = computeWallsLevelFit({
    walls: [straight],
    planes: [{ id: "u", kind: "UNDERSIDE", outer: square(0, 0, 100), z: 3 }],
    getPlaneZAt,
  });
  assert.deepEqual(
    updates[0].pieces[0].map((v) => v.id),
    ["w-0", "w-2"]
  );
}

// thick wall (its head rides on its foot): lowered floor + sloped ceiling —
// the foot goes down to the surface, the head still reaches the underside
{
  const planes = [
    { id: "s", kind: "SURFACE", outer: square(0, 0, 100), z: -3 },
    { id: "u", kind: "UNDERSIDE", outer: square(0, 0, 100), z: 3, slope: 1 },
  ];
  const points = [
    [0, 10],
    [100, 10],
  ];
  const thick = computeWallsLevelFit({
    walls: [wall("w", points, { topFollowsFoot: true })],
    planes,
    getPlaneZAt,
  });
  // top = -3 + 2.5 + offsetTop → 3 at x = 0, 4 at x = 100
  assert.deepEqual(thick.updates[0].offsetsByPointId, {
    "w-0": { offsetBottom: -3, offsetTop: 3.5 },
    "w-1": { offsetBottom: -3, offsetTop: 4.5 },
  });
  // thin wall: fixed head, top = 2.5 + offsetTop
  const thin = computeWallsLevelFit({
    walls: [wall("w", points)],
    planes,
    getPlaneZAt,
  });
  assert.deepEqual(thin.updates[0].offsetsByPointId, {
    "w-0": { offsetBottom: -3, offsetTop: 0.5 },
    "w-1": { offsetBottom: -3, offsetTop: 1.5 },
  });
  // fitted thick wall: nothing left to write
  const fitted = wall("w", points, { topFollowsFoot: true });
  fitted.points[0] = { ...fitted.points[0], offsetBottom: -3, offsetTop: 3.5 };
  fitted.points[1] = { ...fitted.points[1], offsetBottom: -3, offsetTop: 4.5 };
  assert.equal(
    computeWallsLevelFit({ walls: [fitted], planes, getPlaneZAt })
      .fittedWallCount,
    0
  );
}

// closed ring with a single step: a flat underside at 3 m next to one that
// ramps from 3 m (level joint at y = 10) up to 4 m (step at y = 90) — the
// ring is opened on the step, in one piece coming back to its first vertex
{
  const rect = (x0, x1) => [
    { x: x0, y: 0 },
    { x: x1, y: 0 },
    { x: x1, y: 100 },
    { x: x0, y: 100 },
  ];
  const ring = [
    [10, 10],
    [50, 10],
    [90, 10],
    [90, 90],
    [50, 90],
    [10, 90],
  ];
  const fit = computeWallsLevelFit({
    walls: [wall("w", ring, { closeLine: true })],
    planes: [
      { id: "flat", kind: "UNDERSIDE", outer: rect(0, 50), z: 3 },
      { id: "ramp", kind: "UNDERSIDE", outer: rect(50, 100), z: 3 },
    ],
    getPlaneZAt: (plane, point) =>
      plane.id === "ramp" ? 3 + (point.y - 10) / 80 : 3,
  });
  const [update] = fit.updates;
  assert.equal(fit.splitCount, 0);
  assert.equal(update.pieces.length, 1);
  assert.equal(update.closed, false);
  const piece = update.pieces[0];
  assert.equal(piece[0].id, "w-4");
  assert.equal(piece.at(-1).id, "w-4");
  assert.notEqual(piece[0].offsetTop, piece.at(-1).offsetTop);
}

console.log("computeWallsLevelFit: ok");
