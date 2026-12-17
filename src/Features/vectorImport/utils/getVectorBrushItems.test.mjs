import test from "node:test";
import assert from "node:assert/strict";
import getVectorBrushItems, {
  VECTOR_BRUSH_REFUSAL,
  getNearestVectorSegment,
} from "./getVectorBrushItems.js";

const refs = (...ids) => ids.map((id) => ({ id }));
const filled = {
  type: "POLYGON",
  points: refs("a", "b", "c"),
  cuts: [{ points: refs("d", "e", "f") }],
};

test("FACE on a filled vector keeps its contour and holes", () => {
  const { items } = getVectorBrushItems({ vector: filled, partType: "FACE" });
  assert.equal(items.length, 1);
  assert.equal(items[0].key, "FACE");
  assert.deepEqual(items[0].points, refs("a", "b", "c"));
  assert.deepEqual(items[0].cuts, [{ points: refs("d", "e", "f") }]);
});

test("a closed line encloses a face, an open line never does", () => {
  const closed = getVectorBrushItems({
    vector: { type: "POLYLINE", closeLine: true, points: refs("a", "b", "c") },
    partType: "FACE",
    edgeScopeMode: "CONTINUOUS",
  });
  assert.equal(closed.items[0].isFace, true);
  assert.equal(closed.items[0].key, "FACE");
  assert.deepEqual(closed.items[0].cuts, []);
  // its edges stay reachable with the « Arête » part type
  const edges = getVectorBrushItems({
    vector: { type: "POLYLINE", closeLine: true, points: refs("a", "b", "c") },
    partType: "EDGE",
    edgeScopeMode: "CONTINUOUS",
  });
  assert.equal(edges.items[0].key, "RING:0");
  assert.equal(edges.items[0].closeLine, true);
  const open = getVectorBrushItems({
    vector: { type: "POLYLINE", points: refs("a", "b", "c") },
    partType: "FACE",
    edgeScopeMode: "CONTINUOUS",
  });
  assert.equal(open.items[0].isFace, false);
  assert.equal(open.items[0].key, "RING:0");
});

test("edge scope: segment, ring, every ring", () => {
  const clicked = { ringIndex: 1, segmentIndex: 2 };
  const segment = getVectorBrushItems({
    vector: filled,
    partType: "EDGE",
    edgeScopeMode: "SEGMENT",
    clicked,
  }).items;
  assert.equal(segment.length, 1);
  assert.equal(segment[0].key, "SEG:1:2");
  assert.deepEqual(segment[0].points, refs("f", "d"));
  assert.equal(segment[0].closeLine, false);

  const ring = getVectorBrushItems({
    vector: filled,
    partType: "EDGE",
    edgeScopeMode: "CONTINUOUS",
    clicked,
  }).items;
  assert.deepEqual(
    ring.map((item) => item.key),
    ["RING:1"]
  );
  assert.deepEqual(ring[0].points, refs("d", "e", "f"));

  const all = getVectorBrushItems({
    vector: filled,
    partType: "EDGE",
    edgeScopeMode: "ANNOTATION",
    clicked,
  }).items;
  assert.deepEqual(
    all.map((item) => item.key),
    ["RING:0", "RING:1"]
  );
});

test("an open line: its segment or the whole line", () => {
  const vector = { type: "POLYLINE", points: refs("a", "b", "c") };
  const whole = getVectorBrushItems({
    vector,
    partType: "EDGE",
    edgeScopeMode: "CONTINUOUS",
  }).items[0];
  assert.deepEqual(whole.points, refs("a", "b", "c"));
  assert.equal(whole.closeLine, false);
  const segment = getVectorBrushItems({
    vector,
    partType: "EDGE",
    edgeScopeMode: "SEGMENT",
    clicked: { ringIndex: 0, segmentIndex: 1 },
  }).items[0];
  assert.deepEqual(segment.points, refs("b", "c"));
  // a path coming back to its first point is a closed ring
  const loop = getVectorBrushItems({
    vector: { type: "POLYLINE", points: refs("a", "b", "c", "a") },
    partType: "EDGE",
    edgeScopeMode: "CONTINUOUS",
  }).items[0];
  assert.deepEqual(loop.points, refs("a", "b", "c"));
  assert.equal(loop.closeLine, true);
});

test("texts and brush-less templates are refused", () => {
  assert.equal(
    getVectorBrushItems({ vector: { type: "FREE_TEXT" }, partType: "EDGE" })
      .refusal,
    VECTOR_BRUSH_REFUSAL.NOT_A_SHAPE
  );
  assert.equal(
    getVectorBrushItems({
      vector: { type: "POLYLINE", points: refs("a", "b") },
      partType: null,
    }).refusal,
    VECTOR_BRUSH_REFUSAL.INCOMPATIBLE
  );
});

test("nearest segment of the clicked point", () => {
  const vector = {
    type: "POLYGON",
    points: [
      { id: "a", x: 0, y: 0 },
      { id: "b", x: 10, y: 0 },
      { id: "c", x: 10, y: 10 },
      { id: "d", x: 0, y: 10 },
    ],
    cuts: [
      {
        points: [
          { id: "e", x: 4, y: 4 },
          { id: "f", x: 6, y: 4 },
          { id: "g", x: 5, y: 6 },
        ],
      },
    ],
  };
  assert.deepEqual(getNearestVectorSegment(vector, { x: 9.8, y: 5 }), {
    ringIndex: 0,
    segmentIndex: 1,
  });
  assert.deepEqual(getNearestVectorSegment(vector, { x: 5, y: 4.2 }), {
    ringIndex: 1,
    segmentIndex: 0,
  });
  // closing segment of the contour
  assert.deepEqual(getNearestVectorSegment(vector, { x: 0.1, y: 5 }), {
    ringIndex: 0,
    segmentIndex: 3,
  });
});
