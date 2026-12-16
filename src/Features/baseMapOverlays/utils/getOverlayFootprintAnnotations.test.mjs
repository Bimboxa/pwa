import test from "node:test";
import assert from "node:assert/strict";

import getOverlayFootprintAnnotations from "./getOverlayFootprintAnnotations.js";
import prepareFootprintCloneSource from "../../annotations/utils/prepareFootprintCloneSource.js";
import duplicateAnnotationPoints from "../../annotations/utils/duplicateAnnotationPoints.js";
import { isForeignFootprintId } from "../../annotations/constants/foreignFootprint.js";

// source px -> host px: scale 2, translation (10, 20)
const matrix = { a: 2, b: 0, c: 0, d: 2, e: 10, f: 20, scale: 2 };
const sourceBaseMap = { id: "bmB", name: "Niveau B" };

const polygon = {
  id: "a1",
  type: "POLYGON",
  baseMapId: "bmB",
  listingId: "l1",
  fillColor: "#f00",
  points: [
    { id: "p1", x: 0, y: 0 },
    { id: "p2", x: 10, y: 0, type: "circle" },
    { id: "p3", x: 10, y: 10 },
  ],
  cuts: [{ id: "c1", points: [{ id: "p4", x: 1, y: 1 }] }],
  guideLines: [{ points: [{ pointId: "p1", x: 0, y: 0 }] }],
};
const marker = { id: "m1", type: "MARKER", baseMapId: "bmB", point: {} };

test("overlaid annotations become read-only footprints in host px", () => {
  const [row, ...others] = getOverlayFootprintAnnotations({
    overlays: [
      { baseMap: sourceBaseMap, matrix, annotations: [polygon, marker] },
    ],
    hostBaseMapId: "bmA",
  });
  assert.equal(others.length, 0); // the marker is not selectable
  assert.equal(row.id, "overlay::a1");
  assert.ok(isForeignFootprintId(row.id));
  assert.equal(row.baseMapId, "bmA");
  assert.equal(row.foreignAnnotationId, "a1");
  assert.equal(row.foreignBaseMapId, "bmB");
  assert.equal(row.renderedByOverlay, true);
  assert.deepEqual(row.points, [
    { x: 10, y: 20 },
    { x: 30, y: 20, type: "circle" },
    { x: 30, y: 40 },
  ]);
  assert.deepEqual(row.cuts[0].points, [{ x: 12, y: 22 }]);
  assert.equal(row.guideLines, undefined);
  // the source is untouched
  assert.equal(polygon.points[0].id, "p1");
});

test("the copy of a footprint lands on the host base map with its own points", () => {
  const [row] = getOverlayFootprintAnnotations({
    overlays: [{ baseMap: sourceBaseMap, matrix, annotations: [polygon] }],
    hostBaseMapId: "bmA",
  });
  const source = prepareFootprintCloneSource(row, { baseMapId: "bmA" });
  assert.equal(source.isForeignFootprint, undefined);
  assert.equal(source.renderedByOverlay, undefined);
  assert.equal(source.foreignAnnotationId, undefined);
  const { annotation, pointRecords } = duplicateAnnotationPoints(
    { ...source, id: "copy" },
    { imageSize: { width: 100, height: 200 }, baseMapId: source.baseMapId }
  );
  assert.equal(pointRecords.length, 4);
  assert.ok(pointRecords.every((p) => p.baseMapId === "bmA"));
  // normalized against the HOST image
  assert.deepEqual(
    pointRecords.slice(0, 3).map((p) => [p.x, p.y]),
    [
      [0.1, 0.1],
      [0.3, 0.1],
      [0.3, 0.2],
    ]
  );
  assert.ok(annotation.points.every((p) => p.x === undefined && p.id));
  assert.equal(annotation.points[1].type, "circle");
  const sourceIds = new Set(["p1", "p2", "p3", "p4"]);
  assert.ok(pointRecords.every((p) => !sourceIds.has(p.id)));
});
