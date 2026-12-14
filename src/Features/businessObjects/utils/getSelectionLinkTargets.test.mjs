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
