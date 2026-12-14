// Run: node --test src/Features/businessObjects/utils/getSelectionLinkTargets.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

import getSelectionLinkTargets, {
  hasSelectionLinkTargets,
} from "./getSelectionLinkTargets.js";
import {
  PART_LINK_MODE,
  planBusinessObjectPartToggle,
} from "./businessObjectPartLinks.js";
import {
  findHostPart,
  getHostSegmentPathD,
  indexHostParts,
  measureHostPart,
} from "./businessObjectHostPartLinks.js";
import buildLinkHostModel from "./buildLinkHostModel.js";

const node = (nodeId, extra) => ({
  id: nodeId,
  nodeId,
  type: "NODE",
  nodeType: "ANNOTATION",
  ...extra,
});

test("selection targets: whole annotations when no part is selected", () => {
  const targets = getSelectionLinkTargets({
    selectedItems: [
      node("a1"),
      node("a2"),
      node("a1"),
      { id: "o1", type: "BUSINESS_OBJECT" },
    ],
    selectedPartIds: [],
  });
  assert.deepEqual(targets.annotationIds, ["a1", "a2"]);
  assert.equal(hasSelectionLinkTargets(targets), true);
});

test("selection targets: parts win over their annotation", () => {
  const targets = getSelectionLinkTargets({
    selectedItems: [node("a1")],
    selectedPartIds: [
      "a1::MESH3D_FACE::3",
      "a1::MESH3D_EDGE::5_2",
      "a1::SEG::0",
      "a1::INNER_LINE::l1",
      "a1::CUT_SEG::0::1",
    ],
  });
  assert.deepEqual(targets.annotationIds, []);
  assert.equal(targets.meshParts.length, 2);
  assert.equal(targets.meshParts[0].faceIndex, 3);
  assert.deepEqual(targets.segments, [{ annotationId: "a1", index: 0 }]);
  assert.deepEqual(targets.innerLineIds, [
    { annotationId: "a1", innerLineId: "l1" },
  ]);
  assert.equal(targets.unsupportedCount, 1);
});

test("selection targets: the single sub-selected part counts", () => {
  const targets = getSelectionLinkTargets({
    selectedItems: [node("a1", { partId: "a1::SEG::2", partType: "SEG" })],
    selectedPartIds: [],
  });
  assert.deepEqual(targets.segments, [{ annotationId: "a1", index: 2 }]);
});

test("selection targets: nothing selected", () => {
  assert.equal(hasSelectionLinkTargets(getSelectionLinkTargets({})), false);
});

test("part plan with ensure: a part already set is left, never removed", () => {
  const { INCLUDE, EXCLUDE } = PART_LINK_MODE;
  assert.equal(
    planBusinessObjectPartToggle({
      matches: [{ id: "p1", linkMode: INCLUDE }],
      mode: INCLUDE,
      hostFeedsObject: false,
      ensure: true,
    }).reason,
    "ALREADY_SET"
  );
  // the other flavour is still replaced
  assert.equal(
    planBusinessObjectPartToggle({
      matches: [{ id: "p1", linkMode: INCLUDE }],
      mode: EXCLUDE,
      hostFeedsObject: true,
      ensure: true,
    }).action,
    "REPLACED"
  );
});

test("link host: a polyline has its segments, no zone, no closing edge", () => {
  const points = [
    { id: "a", x: 0, y: 0 },
    { id: "b", x: 1, y: 0 },
    { id: "c", x: 1, y: 1 },
  ];
  const open = indexHostParts(buildLinkHostModel({ type: "POLYLINE", points }));
  assert.equal(open.zoneByKey.size, 0);
  assert.deepEqual([...open.segmentByKey.keys()], ["a|b", "b|c"]);
  const closed = indexHostParts(
    buildLinkHostModel({ type: "POLYLINE", points, closeLine: true })
  );
  assert.equal(closed.segmentByKey.size, 3);
  assert.equal(
    buildLinkHostModel({ type: "POLYLINE", points: [points[0]] }),
    null
  );
});

test("link host: a piece of an arc is measured along the arc", () => {
  // half circle of radius 1 through (1,0) → (0,1) → (-1,0), then a straight
  const points = [
    { id: "a", x: 1, y: 0 },
    { id: "b", x: 0, y: 1, type: "circle" },
    { id: "c", x: -1, y: 0 },
    { id: "d", x: -1, y: -2 },
  ];
  const metrics = { imageWidth: 1, imageHeight: 1, meterByPx: 1 };
  const index = indexHostParts(
    buildLinkHostModel({ type: "POLYLINE", points })
  );
  const length = (key) =>
    measureHostPart(findHostPart(index, { kind: "SEGMENT", key }), metrics)
      .length;
  assert.ok(Math.abs(length("a|b") - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(length("b|c") - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(length("c|d") - 2) < 1e-9);

  // through point off the middle, arc over a half turn: 3/4 of a circle
  const wide = indexHostParts(
    buildLinkHostModel({
      type: "POLYLINE",
      points: [
        { id: "a", x: 1, y: 0 },
        { id: "b", x: -1, y: 0, type: "circle" },
        { id: "c", x: 0, y: -1 },
      ],
    })
  );
  const wideLength = (key) =>
    measureHostPart(findHostPart(wide, { kind: "SEGMENT", key }), metrics)
      .length;
  assert.ok(Math.abs(wideLength("a|b") - Math.PI) < 1e-9);
  assert.ok(Math.abs(wideLength("b|c") - Math.PI / 2) < 1e-9);
  // drawn as arcs: angles grow from a to b (sweep 1), a half turn is not "large"
  assert.equal(
    getHostSegmentPathD(wide.segmentByKey.get("a|b")),
    "M1 0 A1 1 0 0 1 -1 0"
  );
  assert.equal(
    getHostSegmentPathD(index.segmentByKey.get("c|d")),
    "M-1 0 L-1 -2"
  );
});
