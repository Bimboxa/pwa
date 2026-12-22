import test from "node:test";
import assert from "node:assert/strict";

import computeBusinessObjectQtiesByAnnotationListing from "./computeBusinessObjectQtiesByAnnotationListing.js";
import getBusinessObjectAnnotationListingSections from "./getBusinessObjectAnnotationListingSections.js";
import expandBusinessObjectsTreeByAnnotationListing from "./expandBusinessObjectsTreeByAnnotationListing.js";
import buildBusinessObjectsTree, {
  getBusinessObjectsTreeDisplayMeta,
} from "./buildBusinessObjectsTree.js";

const qties = (surface) => ({ enabled: true, surface, length: 0, count: 1 });

const annotations = [
  { id: "a1", listingId: "lA", annotationTemplateId: "tA", qties: qties(10) },
  { id: "a2", listingId: "lA", annotationTemplateId: "tA", qties: qties(20) },
  { id: "a3", listingId: "lB", annotationTemplateId: "tB", qties: qties(5) },
  { id: "a4", annotationTemplateId: "tC", qties: qties(1) },
];
const businessObjects = [
  { id: "title", label: "Cuvelage", isTitle: true, sortIndex: "a0" },
  {
    id: "sol",
    label: "Cuvelage au sol",
    unit: "m²",
    parentId: "title",
    sortIndex: "a0",
    linkedTemplateIds: ["tA", "tB"],
  },
  {
    id: "mur",
    label: "Cuvelage au mur",
    unit: "m²",
    parentId: "title",
    sortIndex: "a1",
    linkedTemplateIds: ["tB"],
  },
  { id: "free", label: "Divers", unit: "m²", sortIndex: "a1" },
];
const listingsById = {
  lA: { id: "lA", name: "Cuvelage type A", rank: "a1" },
  lB: { id: "lB", name: "Cuvelage type B", rank: "a0" },
};

const getSections = (rels = []) =>
  getBusinessObjectAnnotationListingSections({
    qtiesByAnnotationListingKey: computeBusinessObjectQtiesByAnnotationListing({
      rels,
      annotations,
      businessObjects,
    }),
    listingsById,
  });

// rows as [number, label, surface | null]
const describe = (rows) => {
  const metas = getBusinessObjectsTreeDisplayMeta(rows);
  return rows.map((row, i) => [
    metas[i].number,
    row.label ?? row.businessObject.label,
    row.qties?.surface ?? null,
  ]);
};

test("quantities are computed per annotation listing", () => {
  const byKey = computeBusinessObjectQtiesByAnnotationListing({
    rels: [],
    annotations,
    businessObjects,
  });
  assert.deepEqual(Object.keys(byKey).sort(), ["lA", "lB"]);
  assert.equal(byKey.lA.qtiesByObjectId.sol.surface, 30);
  assert.equal(byKey.lB.qtiesByObjectId.sol.surface, 5);
  assert.equal(byKey.lA.qtiesByObjectId.mur, undefined);
  assert.equal(byKey.lB.qtiesByObjectId.mur.surface, 5);
});

test("sections follow the annotation listings' rank, no listing last", () => {
  const sections = getSections([
    { id: "r1", annotationId: "a4", businessObjectId: "free" },
  ]);
  assert.deepEqual(
    sections.map(({ key, name, isNoListing }) => [key, name, isNoListing]),
    [
      ["lB", "Cuvelage type B", false],
      ["lA", "Cuvelage type A", false],
      ["", "Sans liste", true],
    ]
  );
});

test("the tree is repeated under one header per annotation listing", () => {
  const rows = expandBusinessObjectsTreeByAnnotationListing(
    buildBusinessObjectsTree(businessObjects),
    { sections: getSections() }
  );
  assert.deepEqual(describe(rows), [
    ["1", "Cuvelage type B", null],
    ["1.1", "Cuvelage", null],
    ["1.1.1", "Cuvelage au sol", 5],
    ["1.1.2", "Cuvelage au mur", 5],
    ["1.2", "Divers", null],
    ["2", "Cuvelage type A", null],
    ["2.1", "Cuvelage", null],
    ["2.1.1", "Cuvelage au sol", 30],
    ["2.1.2", "Cuvelage au mur", null],
    ["2.2", "Divers", null],
  ]);
  assert.equal(new Set(rows.map((row) => row.rowKey)).size, rows.length);
  assert.equal(rows[0].annotationListingRole, "HEADER");
  assert.equal(rows[2].annotationListing.key, "lB");
});

test("qtyOnly keeps, per section, the rows with a quantity and their parents", () => {
  const rows = expandBusinessObjectsTreeByAnnotationListing(
    buildBusinessObjectsTree(businessObjects),
    { sections: getSections(), qtyOnly: true }
  );
  assert.deepEqual(
    rows.map((row) => row.label ?? row.businessObject.label),
    [
      "Cuvelage type B",
      "Cuvelage",
      "Cuvelage au sol",
      "Cuvelage au mur",
      "Cuvelage type A",
      "Cuvelage",
      "Cuvelage au sol",
    ]
  );
});

test("« Décomposer par groupe » is read inside each annotation listing", () => {
  const groups = [{ id: "g1", name: "Fosse 1" }];
  const split = businessObjects.map((o) =>
    o.id === "sol" ? { ...o, splitByGroup: true } : o
  );
  const sections = getBusinessObjectAnnotationListingSections({
    qtiesByAnnotationListingKey: computeBusinessObjectQtiesByAnnotationListing({
      rels: [],
      annotations: annotations.map((a) =>
        a.id === "a1" ? { ...a, annotationGroupId: "g1" } : a
      ),
      businessObjects: split,
      annotationGroups: groups,
    }),
    listingsById,
  });
  const rows = expandBusinessObjectsTreeByAnnotationListing(
    buildBusinessObjectsTree(split),
    { sections, annotationGroups: groups }
  );
  const typeA = describe(rows).filter(([number]) => number.startsWith("2"));
  assert.deepEqual(typeA.slice(0, 5), [
    ["2", "Cuvelage type A", null],
    ["2.1", "Cuvelage", null],
    ["2.1.1", "Cuvelage au sol", 30],
    ["2.1.1.1", "Fosse 1", 10],
    ["2.1.1.2", "Sans groupe", 20],
  ]);
});
