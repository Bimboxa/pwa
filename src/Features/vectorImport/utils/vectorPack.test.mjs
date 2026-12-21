import test from "node:test";
import assert from "node:assert/strict";

import {
  buildVectorPack,
  decodeVectorPack,
  getHiddenLayerIndexes,
  getPackObject,
} from "./vectorPack.js";
import {
  buildVectorPackIndex,
  getNearestPackSegments,
  getPackVerticesNearLine,
  pickPackEnclosingShape,
  pickPackPolygon,
  pickPackSegment,
  pickPackVertex,
} from "./vectorPackIndex.js";
import getVectorPackSvgBuckets from "./getVectorPackSvgBuckets.js";
import createBaseMapVectorPicker from "./createBaseMapVectorPicker.js";
import getVectorBrushItems from "./getVectorBrushItems.js";

// Y-down frame, 1 drawing unit = 1 pixel, 100 × 100.
const frame = {
  minX: 0,
  minY: 0,
  maxY: 100,
  scale: 1,
  width: 100,
  height: 100,
  yDown: true,
};
const square = (x, y, size) => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];
const drawing = {
  layers: [{ name: "walls" }, { name: "rooms" }],
  objects: [
    // open line
    {
      kind: "POLYLINE",
      layer: "walls",
      color: "#000000",
      points: [
        { x: 10, y: 10 },
        { x: 90, y: 10 },
      ],
    },
    // path coming back to its start: stored closed, 4 points
    {
      kind: "POLYLINE",
      layer: "walls",
      color: "#000000",
      strokeWidth: 0.2,
      points: [...square(20, 20, 20), { x: 20, y: 20 }],
    },
    // filled surface with a hole
    {
      kind: "POLYGON",
      layer: "rooms",
      color: "#ff0000",
      points: square(50, 50, 40),
      holes: [square(60, 60, 10)],
    },
    {
      kind: "TEXT",
      layer: "rooms",
      color: "#000000",
      text: "A",
      center: { x: 5, y: 95 },
      textHeight: 4,
      textWidth: 3,
      rotation: 0,
      textAlign: "CENTER",
    },
  ],
};
const build = () =>
  decodeVectorPack(
    buildVectorPack({ drawing, frame, metersPerUnit: 1 }).buffer
  );

test("a pack round-trips objects, rings, styles, layers and texts", () => {
  const { buffer, layers } = buildVectorPack({
    drawing,
    frame,
    hiddenLayers: new Set(["rooms"]),
    metersPerUnit: 1,
  });
  assert.deepEqual(layers, [
    { name: "walls", initiallyHidden: false, count: 2 },
    { name: "rooms", initiallyHidden: true, count: 2 },
  ]);
  const pack = decodeVectorPack(buffer);
  assert.equal(pack.objectCount, 3);
  assert.equal(pack.ringCount, 4);
  assert.equal(pack.pointCount, 2 + 4 + 4 + 4);
  assert.equal(pack.texts.length, 1);

  const line = getPackObject(pack, 0);
  assert.equal(line.type, "POLYLINE");
  assert.equal(line.closeLine, false);
  assert.deepEqual(
    line.points.map((p) => [p.x, p.y]),
    [
      [10, 10],
      [90, 10],
    ]
  );

  const loop = getPackObject(pack, 1);
  assert.equal(loop.closeLine, true);
  assert.equal(loop.points.length, 4);
  // 0.2 unit wide at 1 m per unit
  const loopStyle = pack.styles[pack.objectStyle[1]];
  assert.equal(loopStyle.strokeWidthUnit, "CM");
  assert.ok(Math.abs(loopStyle.strokeWidth - 20) < 1e-9);
  assert.equal(pack.styles[pack.objectStyle[0]].strokeWidthUnit, "PX");

  const room = getPackObject(pack, 2, "map");
  assert.equal(room.id, "map:2");
  assert.equal(room.type, "POLYGON");
  assert.equal(room.layerName, "rooms");
  assert.equal(room.cuts.length, 1);
  assert.equal(new Set(room.points.map((p) => p.id)).size, 4);
  assert.deepEqual([...getHiddenLayerIndexes(pack, ["rooms"])], [1]);
});

test("the index picks segments, surfaces and nearest segments", () => {
  const pack = build();
  const index = buildVectorPackIndex(pack);
  // 2 − 1 open, 4 closed loop, 4 contour + 4 hole
  assert.equal(index.segmentCount, 1 + 4 + 8);

  // near the open line
  const onLine = pickPackSegment(index, { x: 50, y: 11 }, 3);
  assert.deepEqual(
    [onLine.objectIndex, onLine.ringIndex, onLine.segmentIndex],
    [0, 0, 0]
  );
  // closing segment of the loop (20,40) → (20,20): 4th segment
  const closing = pickPackSegment(index, { x: 21, y: 30 }, 3);
  assert.deepEqual([closing.objectIndex, closing.segmentIndex], [1, 3]);
  // edge of the hole: second ring of the surface
  const hole = pickPackSegment(index, { x: 65, y: 60.5 }, 3);
  assert.deepEqual([hole.objectIndex, hole.ringIndex], [2, 1]);
  assert.equal(pickPackSegment(index, { x: 5, y: 50 }, 3), null);
  // hidden layer: skipped
  assert.equal(
    pickPackSegment(index, { x: 65, y: 60.5 }, 3, new Set([1])),
    null
  );

  assert.equal(pickPackPolygon(index, { x: 80, y: 80 }), 2);
  assert.equal(pickPackPolygon(index, { x: 65, y: 65 }), -1); // in the hole
  assert.equal(pickPackPolygon(index, { x: 30, y: 30 }), -1); // a line loop
  assert.equal(pickPackPolygon(index, { x: 80, y: 80 }, new Set([1])), -1);

  const all = getNearestPackSegments(index, { x: 30, y: 30 }, 100);
  assert.equal(all.length / 4, 13);
  const few = getNearestPackSegments(index, { x: 30, y: 30 }, 4);
  assert.ok(few.length / 4 >= 4);
  const walls = getNearestPackSegments(
    index,
    { x: 30, y: 30 },
    100,
    new Set([1])
  );
  assert.equal(walls.length / 4, 5);
});

test("the index lists the vertices along a line, each one once", () => {
  const pack = build();
  const index = buildVectorPackIndex(pack);
  const sorted = (flat) => {
    const points = [];
    for (let i = 0; i < flat.length; i += 2)
      points.push(`${flat[i]},${flat[i + 1]}`);
    return points.sort();
  };

  // vertical line x = 20.5: the left side of the small square only
  assert.deepEqual(
    sorted(getPackVerticesNearLine(index, { x: 20.5, y: 0 }, { x: 20.5, y: 100 }, 1)),
    ["20,20", "20,40"]
  );
  // horizontal line y = 10: both ends of the open line
  assert.deepEqual(
    sorted(getPackVerticesNearLine(index, { x: 0, y: 10 }, { x: 100, y: 10 }, 1)),
    ["10,10", "90,10"]
  );
  // diagonal x = y: the corners of the squares lying on it
  assert.deepEqual(
    sorted(getPackVerticesNearLine(index, { x: 0, y: 0 }, { x: 100, y: 100 }, 0.5)),
    ["10,10", "20,20", "40,40", "50,50", "60,60", "70,70", "90,90"]
  );
  // hidden layer skipped
  assert.deepEqual(
    sorted(
      getPackVerticesNearLine(
        index,
        { x: 0, y: 0 },
        { x: 100, y: 100 },
        0.5,
        getHiddenLayerIndexes(pack, ["rooms"])
      )
    ),
    ["10,10", "20,20", "40,40"]
  );
});

test("svg buckets batch by layer and style", () => {
  const buckets = getVectorPackSvgBuckets(build());
  assert.equal(buckets.length, 3);
  const [line, loop, room] = buckets;
  assert.equal(line.d, "M10 10L90 10");
  assert.ok(loop.d.endsWith("Z") && !loop.polygon);
  // contour and hole wound in opposite directions (nonzero fill)
  assert.equal(room.polygon, true);
  assert.equal(room.d.split("M").length - 1, 2);
});

test("the picker answers in editor pixels and feeds the brush", () => {
  const pack = build();
  const index = buildVectorPackIndex(pack);
  // editor frame twice the pack frame
  const picker = createBaseMapVectorPicker({
    pack,
    getIndex: () => index,
    hiddenLayers: new Set(),
    baseMap: { id: "map", projectId: "project" },
    imageSize: { width: 200, height: 200 },
  });
  const hit = picker.pick({ x: 100, y: 22 }, 6);
  assert.equal(hit.vector.id, "map:0");
  assert.deepEqual(hit.vector.points[1], { id: "1", x: 180, y: 20 });
  assert.deepEqual(hit.vector.imageSize, { width: 200, height: 200 });
  // inside the surface, away from any edge
  const face = picker.pick({ x: 170, y: 170 }, 2);
  assert.equal(face.vector.type, "POLYGON");
  assert.equal(face.clicked.ringIndex, 0);
  assert.equal(picker.pick({ x: 10, y: 100 }, 2), null);

  // drawing snap: the end of the open line (90, 10) → editor (180, 20)
  const vertex = picker.pickVertex({ x: 178, y: 21 }, 5);
  assert.deepEqual([vertex.x, vertex.y], [180, 20]);
  assert.equal(picker.pickVertex({ x: 100, y: 22 }, 5), null);
  assert.equal(pickPackVertex(index, { x: 89, y: 10 }, 3, new Set([0])), null);

  const lines = picker.getDetectionAnnotations({ x: 60, y: 60 }, 100);
  assert.equal(lines.length, 13);
  assert.equal(lines[0].type, "POLYLINE");
  assert.equal(lines[0].points.length, 2);
});

test("a closed outline is a surface for the brush, whatever its hatching", () => {
  // a room outline (closed line), hatched by loose segments, holding a
  // smaller closed outline
  const hatched = {
    layers: [{ name: "zones" }],
    objects: [
      {
        kind: "POLYLINE",
        layer: "zones",
        color: "#ff00bf",
        points: [...square(10, 10, 80), { x: 10, y: 10 }],
      },
      ...[30, 50, 70].map((x) => ({
        kind: "POLYLINE",
        layer: "zones",
        color: "#ff00bf",
        points: [
          { x: 10, y: x },
          { x, y: 10 },
        ],
      })),
      {
        kind: "POLYLINE",
        layer: "zones",
        color: "#000000",
        closed: true,
        points: square(60, 60, 10),
      },
    ],
  };
  const pack = decodeVectorPack(
    buildVectorPack({ drawing: hatched, frame, metersPerUnit: 1 }).buffer
  );
  const index = buildVectorPackIndex(pack);
  // on a hatch line, inside the room
  assert.equal(pickPackEnclosingShape(index, { x: 20, y: 20 }), 0);
  // inside the small outline: the smallest shape wins
  assert.equal(pickPackEnclosingShape(index, { x: 65, y: 65 }), 4);
  assert.equal(pickPackEnclosingShape(index, { x: 5, y: 5 }), -1);
  assert.equal(
    pickPackEnclosingShape(index, { x: 20, y: 20 }, new Set([0])),
    -1
  );

  const picker = createBaseMapVectorPicker({
    pack,
    getIndex: () => index,
    hiddenLayers: new Set(),
    baseMap: { id: "map", projectId: "project" },
    imageSize: { width: 100, height: 100 },
  });
  // lines first by default: the hatch line under the cursor
  assert.equal(picker.pick({ x: 20, y: 20 }, 3).vector.id, "map:1");
  // surfaces first: the room
  const hit = picker.pick({ x: 20, y: 20 }, 3, { preferSurface: true });
  assert.equal(hit.vector.id, "map:0");
  const { items } = getVectorBrushItems({
    vector: hit.vector,
    partType: "FACE",
    edgeScopeMode: "SEGMENT",
    clicked: hit.clicked,
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].isFace, true);
  assert.equal(items[0].points.length, 4);
  // an open line still gives edges in « Facette » mode
  const open = getVectorBrushItems({
    vector: picker.pick({ x: 20, y: 20 }, 3).vector,
    partType: "FACE",
    edgeScopeMode: "CONTINUOUS",
  });
  assert.equal(open.items[0].isFace, false);
});
