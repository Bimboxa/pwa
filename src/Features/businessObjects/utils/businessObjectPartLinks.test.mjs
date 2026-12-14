// Run: node --test src/Features/businessObjects/utils/businessObjectPartLinks.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

import {
  PART_LINK_MODE,
  getEffectivePartLinks,
  getPartLinkMode,
  isAnnotationFeedingBusinessObject,
  isBusinessObjectPartLink,
  planBusinessObjectPartScope,
  planBusinessObjectPartToggle,
} from "./businessObjectPartLinks.js";
import {
  buildHostPartLinkFields,
  findHostPart,
  findHostPartLinkMatches,
  indexHostParts,
  measureHostPart,
  resolveHostPartKey,
} from "./businessObjectHostPartLinks.js";
import computeBusinessObjectQties from "./computeBusinessObjectQties.js";
import buildHostPartsModel from "../../hostParts/utils/buildHostPartsModel.js";

const { INCLUDE, EXCLUDE } = PART_LINK_MODE;

test("row helpers: a template paint is not a part link", () => {
  assert.equal(isBusinessObjectPartLink({ annotationTemplateId: "t1" }), false);
  assert.equal(isBusinessObjectPartLink({ businessObjectId: "o1" }), true);
  assert.equal(getPartLinkMode({ linkMode: "EXCLUDE" }), EXCLUDE);
  assert.equal(getPartLinkMode({}), INCLUDE);
});

test("host feeds the object: rel, or linked template without exclusion", () => {
  const annotation = { id: "a1", annotationTemplateId: "t1" };
  const feeds = (businessObject, relIds = []) =>
    isAnnotationFeedingBusinessObject({
      annotation,
      businessObject,
      relAnnotationIdSet: new Set(relIds),
    });
  assert.equal(feeds({ id: "o1" }), false);
  assert.equal(feeds({ id: "o1" }, ["a1"]), true);
  assert.equal(feeds({ id: "o1", linkedTemplateIds: ["t1"] }), true);
  assert.equal(
    feeds({
      id: "o1",
      linkedTemplateIds: ["t1"],
      excludedAnnotationIds: ["a1"],
    }),
    false
  );
});

test("toggle plan: add, re-click removes, other flavour replaces", () => {
  assert.deepEqual(
    planBusinessObjectPartToggle({
      matches: [],
      mode: INCLUDE,
      hostFeedsObject: false,
    }),
    { action: "ADDED", deleteIds: [], add: true }
  );
  assert.deepEqual(
    planBusinessObjectPartToggle({
      matches: [{ id: "p1", linkMode: INCLUDE }],
      mode: INCLUDE,
      hostFeedsObject: false,
    }),
    { action: "REMOVED", deleteIds: ["p1"], add: false }
  );
  assert.deepEqual(
    planBusinessObjectPartToggle({
      matches: [{ id: "p1", linkMode: INCLUDE }],
      mode: EXCLUDE,
      hostFeedsObject: true,
    }),
    { action: "REPLACED", deleteIds: ["p1"], add: true }
  );
});

test("toggle plan: a pointless link is refused", () => {
  assert.equal(
    planBusinessObjectPartToggle({
      matches: [],
      mode: INCLUDE,
      hostFeedsObject: true,
    }).reason,
    "ALREADY_LINKED"
  );
  assert.equal(
    planBusinessObjectPartToggle({
      matches: [],
      mode: EXCLUDE,
      hostFeedsObject: false,
    }).reason,
    "NOT_LINKED"
  );
});

test("effective parts: the most precise link wins", () => {
  const parts = [
    { id: "p1", annotationId: "a1", mode: INCLUDE, counted: true },
    { id: "p2", annotationId: "a2", mode: INCLUDE, counted: true },
    { id: "p3", annotationId: "a1", mode: EXCLUDE, counted: true },
    { id: "p4", annotationId: "a2", mode: EXCLUDE, counted: true },
    { id: "p5", annotationId: "a1", mode: EXCLUDE, counted: false },
  ];
  // a1 feeds the object as a whole, a2 does not
  const effective = getEffectivePartLinks(parts, new Set(["a1"]));
  assert.deepEqual(
    effective.map(({ part, sign }) => [part.id, sign]),
    [
      ["p2", 1],
      ["p3", -1],
    ]
  );
});

const qties = (surface, length = 0) => ({
  enabled: true,
  surface,
  length,
  count: 1,
});

test("quantities: an included face adds its surface, never a unit", () => {
  const { qtiesByObjectId, partsByObjectId } = computeBusinessObjectQties({
    rels: [],
    annotations: [{ id: "a1", annotationTemplateId: "t1", qties: qties(10) }],
    businessObjects: [{ id: "o1", unit: "m²" }],
    partLinks: [
      {
        id: "p1",
        businessObjectId: "o1",
        annotationId: "a1",
        mode: INCLUDE,
        partType: "FACE",
        surface: 4,
        length: 0,
        counted: true,
      },
    ],
  });
  assert.equal(qtiesByObjectId.o1.surface, 4);
  assert.equal(qtiesByObjectId.o1.count, 0);
  assert.equal(partsByObjectId.o1.length, 1);
});

test("quantities: an excluded face is subtracted from a linked annotation", () => {
  const args = {
    rels: [{ id: "r1", annotationId: "a1", businessObjectId: "o1" }],
    annotations: [{ id: "a1", annotationTemplateId: "t1", qties: qties(10) }],
    businessObjects: [{ id: "o1", unit: "m²" }],
  };
  const part = {
    id: "p1",
    businessObjectId: "o1",
    annotationId: "a1",
    partType: "FACE",
    surface: 4,
    length: 0,
    counted: true,
  };
  const excluded = computeBusinessObjectQties({
    ...args,
    partLinks: [{ ...part, mode: EXCLUDE }],
  });
  assert.equal(excluded.qtiesByObjectId.o1.surface, 6);
  assert.equal(excluded.qtiesByObjectId.o1.count, 1);
  // included on an annotation already linked as a whole: ignored
  const included = computeBusinessObjectQties({
    ...args,
    partLinks: [{ ...part, mode: INCLUDE }],
  });
  assert.equal(included.qtiesByObjectId.o1.surface, 10);
  assert.equal(included.partsByObjectId.o1, undefined);
});

test("quantities: orphan parts and parts of an absent host are left out", () => {
  const { qtiesByObjectId } = computeBusinessObjectQties({
    rels: [],
    annotations: [{ id: "a1", annotationTemplateId: "t1", qties: qties(10) }],
    businessObjects: [{ id: "o1", unit: "m²" }],
    partLinks: [
      {
        id: "p1",
        businessObjectId: "o1",
        annotationId: "a1",
        mode: INCLUDE,
        partType: "FACE",
        surface: 4,
        counted: false,
      },
      {
        id: "p2",
        businessObjectId: "o1",
        annotationId: "gone",
        mode: INCLUDE,
        partType: "FACE",
        surface: 4,
        counted: true,
      },
    ],
  });
  assert.equal(qtiesByObjectId.o1, undefined);
});

// 2D parts: a 1 × 1 normalized square split in two by an inner line E–F.
function makeSplitSquare() {
  const coords = {
    A: [0, 0],
    B: [1, 0],
    C: [1, 1],
    D: [0, 1],
    E: [0.25, 0],
    F: [0.25, 1],
  };
  const positions = new Map(
    Object.entries(coords).map(([id, [x, y]]) => [id, { x, y }])
  );
  return buildHostPartsModel(
    {
      points: ["A", "E", "B", "C", "F", "D"].map((id) => ({ id })),
      cuts: [],
      innerPoints: [],
      innerLines: [{ id: "L0", points: [{ pointId: "E" }, { pointId: "F" }] }],
    },
    positions
  );
}

test("2D parts: found by point ids and measured on the live geometry", () => {
  const index = indexHostParts(makeSplitSquare());
  assert.equal(index.zoneByKey.size, 2);
  const metrics = { imageWidth: 1000, imageHeight: 500, meterByPx: 0.01 };

  const zone = [...index.zoneByKey.values()].find((z) =>
    z.vertexIds.includes("A")
  );
  const fields = buildHostPartLinkFields({ kind: "ZONE", part: zone, z: 2 });
  assert.equal(fields.partType, "FACE");
  assert.equal(fields.hostPart.key, zone.key);
  assert.equal(fields.geometry.polygons[0].contour[0][2], 2);
  // 0.25 × 1 of a 10 m × 5 m plan
  const zoneQties = measureHostPart(
    findHostPart(index, fields.hostPart),
    metrics
  );
  assert.ok(Math.abs(zoneQties.surface - 12.5) < 1e-9);

  const segment = index.segmentByKey.get("E|F");
  const edge = buildHostPartLinkFields({ kind: "SEGMENT", part: segment });
  assert.equal(edge.partType, "EDGE");
  const edgeQties = measureHostPart(
    findHostPart(index, edge.hostPart),
    metrics
  );
  assert.ok(Math.abs(edgeQties.length - 5) < 1e-9);

  // a part whose points are gone, or a base map without scale: not counted
  assert.equal(findHostPart(index, { kind: "ZONE", key: "X|Y|Z" }), null);
  assert.equal(measureHostPart(null, metrics).enabled, false);
  assert.equal(
    measureHostPart(findHostPart(index, edge.hostPart), null).enabled,
    false
  );
});

test("2D parts: a stale key falls back on the snapshot (Krto import)", () => {
  const index = indexHostParts(makeSplitSquare());
  const zone = [...index.zoneByKey.values()].find((z) =>
    z.vertexIds.includes("A")
  );
  const segment = index.segmentByKey.get("E|F");
  // point ids renewed: the keys no longer exist on the host
  const staleZone = {
    ...buildHostPartLinkFields({ kind: "ZONE", part: zone }).hostPart,
    key: "old1|old2",
  };
  const staleSegment = {
    ...buildHostPartLinkFields({ kind: "SEGMENT", part: segment }).hostPart,
    key: "old3|old4",
  };
  assert.equal(findHostPart(index, staleZone), null);
  assert.equal(resolveHostPartKey(index, staleZone), zone.key);
  assert.equal(resolveHostPartKey(index, staleSegment), "E|F");
  // a click on the part still toggles the stale row
  const rows = [{ id: "p1", hostAnnotationId: "h1", hostPart: staleZone }];
  const click = { hostAnnotationId: "h1", kind: "ZONE", key: zone.key };
  assert.equal(findHostPartLinkMatches(rows, click).length, 0);
  assert.equal(findHostPartLinkMatches(rows, click, index).length, 1);
});

test("2D parts: matches of a click are the rows of the same host part", () => {
  const rows = [
    { id: "p1", hostAnnotationId: "h1", hostPart: { kind: "ZONE", key: "k" } },
    { id: "p2", hostAnnotationId: "h2", hostPart: { kind: "ZONE", key: "k" } },
    { id: "p3", hostAnnotationId: "h1", geometry: {} },
  ];
  assert.deepEqual(
    findHostPartLinkMatches(rows, {
      hostAnnotationId: "h1",
      kind: "ZONE",
      key: "k",
    }).map((row) => row.id),
    ["p1"]
  );
});

test("part scope: the clicked part decides for every part of the scope", () => {
  const { INCLUDE, EXCLUDE } = PART_LINK_MODE;
  const item = (id, matches = []) => ({ candidate: { id }, matches });

  // bare clicked part: every part is set, the ones already there are left
  const added = planBusinessObjectPartScope({
    items: [
      item("a"),
      item("b", [{ id: "p1", linkMode: INCLUDE }]),
      item("c", [{ id: "p2", linkMode: EXCLUDE }]),
    ],
    mode: INCLUDE,
    hostFeedsObject: false,
  });
  assert.equal(added.action, "ADDED");
  assert.deepEqual(
    added.add.map((entry) => entry.candidate.id),
    ["a", "c"]
  );
  assert.deepEqual(added.deleteIds, ["p2"]);

  // clicked part already linked: the links of that mode go on the scope
  const removed = planBusinessObjectPartScope({
    items: [
      item("a", [{ id: "p0", linkMode: INCLUDE }]),
      item("b", [{ id: "p1", linkMode: INCLUDE }]),
      item("c", [{ id: "p2", linkMode: EXCLUDE }]),
      item("d"),
    ],
    mode: INCLUDE,
    hostFeedsObject: false,
  });
  assert.equal(removed.action, "REMOVED");
  assert.deepEqual(removed.add, []);
  assert.deepEqual(removed.deleteIds, ["p0", "p1"]);

  // refused like a plain click
  assert.equal(
    planBusinessObjectPartScope({
      items: [item("a"), item("b")],
      mode: INCLUDE,
      hostFeedsObject: true,
    }).reason,
    "ALREADY_LINKED"
  );
});
