// node --test src/Features/annotationTransform/utils/subSelectionMove.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

import getSubSelectionPointIds from "./getSubSelectionPointIds.js";
import applyPointUpdatesToAnnotation from "./applyPointUpdatesToAnnotation.js";

const pt = (id, x, y) => ({ id, x, y });
const polygon = {
  id: "A",
  type: "POLYGON",
  points: [pt("p0", 0, 0), pt("p1", 10, 0), pt("p2", 10, 10), pt("p3", 0, 10)],
  cuts: [
    {
      points: [pt("c0", 2, 2), pt("c1", 4, 2), pt("c2", 4, 4), pt("c3", 2, 4)],
    },
    { points: [pt("d0", 6, 6), pt("d1", 8, 6), pt("d2", 8, 8)] },
  ],
};
const sorted = (ids) => [...ids].sort();

test("no sub-selection: the annotation is carried whole", () => {
  assert.equal(
    getSubSelectionPointIds({ annotation: polygon, selectedItem: { id: "A" } }),
    null
  );
});

test("selected points of an opening", () => {
  const ids = getSubSelectionPointIds({
    annotation: polygon,
    selectedItem: { id: "A", pointId: "c0" },
    selectedPointIds: ["c0", "c1", "c2", "c3"],
  });
  assert.deepEqual(sorted(ids), ["c0", "c1", "c2", "c3"]);
});

test("segments of an opening, closing segment included", () => {
  const ids = getSubSelectionPointIds({
    annotation: polygon,
    selectedPartIds: ["A::CUT_SEG::1::2"],
  });
  assert.deepEqual(sorted(ids), ["d0", "d2"]);
});

test("whole opening part", () => {
  const ids = getSubSelectionPointIds({
    annotation: polygon,
    selectedItem: { id: "A", partId: "A::CUT::0", partType: "CUT" },
  });
  assert.deepEqual(sorted(ids), ["c0", "c1", "c2", "c3"]);
});

test("contour segment: both ends", () => {
  const ids = getSubSelectionPointIds({
    annotation: polygon,
    selectedItem: { id: "A", partId: "A::SEG::3", partType: "SEG" },
  });
  assert.deepEqual(sorted(ids), ["p0", "p3"]);
});

test("open polyline has no closing segment", () => {
  const line = { id: "L", type: "POLYLINE", points: polygon.points };
  assert.equal(
    getSubSelectionPointIds({
      annotation: line,
      selectedPartIds: ["L::SEG::3"],
    }),
    null
  );
});

test("every segment selected (double-click): carried whole", () => {
  const partIds = [
    ...[0, 1, 2, 3].map((i) => `A::SEG::${i}`),
    ...[0, 1, 2, 3].map((i) => `A::CUT_SEG::0::${i}`),
    ...[0, 1, 2].map((i) => `A::CUT_SEG::1::${i}`),
  ];
  assert.equal(
    getSubSelectionPointIds({ annotation: polygon, selectedPartIds: partIds }),
    null
  );
});

test("foreign points and parts are ignored", () => {
  assert.equal(
    getSubSelectionPointIds({
      annotation: polygon,
      selectedPointIds: ["zz"],
      selectedPartIds: ["B::SEG::0", "A::LABEL::0"],
    }),
    null
  );
});

test("applyPointUpdatesToAnnotation moves the listed points only", () => {
  const withLine = {
    ...polygon,
    guideLines: [
      {
        points: [
          { pointId: "c0", x: 2, y: 2 },
          { pointId: "p0", x: 0, y: 0 },
        ],
      },
    ],
  };
  const moved = applyPointUpdatesToAnnotation(
    withLine,
    new Map([["c0", { x: 3, y: 5 }]])
  );
  assert.deepEqual(moved.cuts[0].points[0], pt("c0", 3, 5));
  assert.deepEqual(moved.cuts[0].points[1], pt("c1", 4, 2));
  assert.deepEqual(moved.points, polygon.points);
  assert.deepEqual(moved.guideLines[0].points[0], {
    pointId: "c0",
    x: 3,
    y: 5,
  });
  assert.deepEqual(moved.guideLines[0].points[1], {
    pointId: "p0",
    x: 0,
    y: 0,
  });
  // the source is untouched
  assert.equal(polygon.cuts[0].points[0].x, 2);
});
