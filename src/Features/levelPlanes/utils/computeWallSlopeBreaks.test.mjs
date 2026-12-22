// Run: node src/Features/levelPlanes/utils/computeWallSlopeBreaks.test.mjs
import assert from "node:assert/strict";

import expandWallsWithSlopeBreaks from "./computeWallSlopeBreaks.js";

const pt = (id, x, y, offsetTop = 0) => ({
  id,
  type: "square",
  x,
  y,
  offsetBottom: 0,
  offsetTop,
});

// a ridge from (30, 0) to (30, 100), its ends are points of the plane
const ridge = { a: pt("r0", 30, 0), b: pt("r1", 30, 100) };
const planes = [{ breakSegments: [ridge] }];

// closed wall drawn on the outline: the ends of the ridge lie on it and are
// shared; the closing segment is a segment like the others
{
  const wall = {
    id: "w",
    closeLine: true,
    points: [
      pt("a", 0, 0),
      pt("b", 100, 0),
      pt("c", 100, 100),
      pt("d", 0, 100),
    ],
  };
  const { walls, insertionsByWallId } = expandWallsWithSlopeBreaks({
    walls: [wall],
    planes,
    tolerancePx: 1,
  });
  assert.deepEqual(
    insertionsByWallId.w.map((i) => [
      i.sharedId,
      i.afterPointId,
      i.beforePointId,
    ]),
    [
      ["r0", "a", "b"],
      ["r1", "c", "d"],
    ]
  );
  assert.equal(walls[0].points.length, 6);
  assert.equal(walls[0].points[1]._inserted, true);
}

// wall crossing the ridge: a new vertex at the crossing, with the offsets of
// the wall there
{
  const wall = { id: "w", points: [pt("a", 10, 50, 0), pt("b", 50, 50, 2)] };
  const { walls, insertionsByWallId } = expandWallsWithSlopeBreaks({
    walls: [wall],
    planes,
    tolerancePx: 1,
  });
  const [insertion] = insertionsByWallId.w;
  assert.equal(insertion.sharedId, null);
  assert.deepEqual([insertion.x, insertion.y], [30, 50]);
  assert.equal(walls[0].points[1].offsetTop, 1);
}

// a vertex already at the break, an arc, no break line: nothing added
{
  const atBreak = {
    id: "w",
    points: [pt("a", 0, 0), pt("m", 30, 0), pt("b", 100, 0)],
  };
  const arc = {
    id: "arc",
    points: [
      pt("a", 0, 50),
      { ...pt("k", 30, 60), type: "circle" },
      pt("b", 100, 50),
    ],
  };
  const result = expandWallsWithSlopeBreaks({
    walls: [atBreak, arc],
    planes,
    tolerancePx: 1,
  });
  assert.deepEqual(result.insertionsByWallId, {});
  assert.deepEqual(
    expandWallsWithSlopeBreaks({ walls: [atBreak], planes: [{}] })
      .insertionsByWallId,
    {}
  );
}

console.log("computeWallSlopeBreaks: ok");
