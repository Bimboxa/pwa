import test from "node:test";
import assert from "node:assert/strict";

import buildBusinessObjectLegendIndex, {
  getBusinessObjectLegendLayers,
} from "./buildBusinessObjectLegendIndex.js";
import applyBusinessObjectLegend, {
  LEGEND_UNLINKED_STYLE,
} from "./applyBusinessObjectLegend.js";
import buildBusinessObjectLegendItems from "./buildBusinessObjectLegendItems.js";

const objects = [
  {
    id: "q2",
    parentId: null,
    sortIndex: "a1",
    label: "Enduit",
    color: "#0000ff",
    fillType: "HATCHING",
    linkedTemplateIds: ["tplWall"],
    excludedAnnotationIds: ["wallExcluded"],
  },
  {
    id: "q1",
    parentId: null,
    sortIndex: "a0",
    label: "Béton",
    color: "#ff0000",
    fillType: "SOLID",
  },
  { id: "t", parentId: null, sortIndex: "a2", isTitle: true, color: "#000" },
];
const rels = [
  { annotationId: "wall1", businessObjectId: "q1" },
  { annotationId: "slab", businessObjectId: "q1" },
  { annotationId: "x", businessObjectId: "t" },
  { annotationId: "y", businessObjectId: "unknown" },
];
const index = buildBusinessObjectLegendIndex({
  businessObjects: objects,
  rels,
});

const wall1 = { id: "wall1", type: "POLYGON", annotationTemplateId: "tplWall" };
const wallExcluded = {
  id: "wallExcluded",
  type: "POLYGON",
  annotationTemplateId: "tplWall",
};
const slab = { id: "slab", type: "POLYGON", annotationTemplateId: "tplSlab" };
const free = { id: "free", type: "POLYLINE", color3D: "#123456" };
const label = { id: "label", type: "LABEL" };
const cell = { id: "cell", type: "POLYGON", isMeshCell: true };

test("styles follow the tree order, titles carry none", () => {
  assert.deepEqual(
    index.styles.map((s) => s.businessObjectId),
    ["q1", "q2"]
  );
});

test("layers: rel ∪ template links, minus exclusions, tree order", () => {
  assert.deepEqual(
    getBusinessObjectLegendLayers(index, wall1).map((s) => s.businessObjectId),
    ["q1", "q2"]
  );
  assert.deepEqual(
    getBusinessObjectLegendLayers(index, slab).map((s) => s.businessObjectId),
    ["q1"]
  );
  assert.equal(getBusinessObjectLegendLayers(index, wallExcluded), null);
  assert.equal(getBusinessObjectLegendLayers(index, free), null);
});

test("no index: the input array is returned as is", () => {
  const annotations = [wall1];
  assert.equal(applyBusinessObjectLegend(annotations, null), annotations);
});

test("linked annotations take the blend, the others the unlinked style", () => {
  const [w, s, f, l, c] = applyBusinessObjectLegend(
    [wall1, slab, free, label, cell],
    index
  );
  assert.equal(w.fillColor, "#800080");
  assert.equal(w.strokeColor, "#800080");
  assert.equal(w._legend.patterns.length, 1);
  assert.equal(s.fillColor, "#ff0000");
  assert.equal(s._legend.hasSolid, true);
  assert.equal(f._soloDimmed, true);
  // non quantified types and mesh cells are left untouched
  assert.equal(l, label);
  assert.equal(c, cell);
});

test("a legend style overrides the own 3D color / material", () => {
  const source = { ...slab, color3D: "#111111", material3d: "CONCRETE" };
  const [restyled] = applyBusinessObjectLegend([source], index);
  assert.equal(restyled.color3D, undefined);
  assert.equal(restyled.material3d, undefined);
});

test("unlinked styles: hidden drops, wireframe restyles in place", () => {
  const hidden = applyBusinessObjectLegend([wall1, free], index, {
    unlinkedStyle: LEGEND_UNLINKED_STYLE.HIDDEN,
  });
  assert.deepEqual(
    hidden.map((a) => a.id),
    ["wall1"]
  );
  const [wire] = applyBusinessObjectLegend([free], index, {
    unlinkedStyle: LEGEND_UNLINKED_STYLE.WIREFRAME,
  });
  assert.equal(wire.fillOpacity, 0);
  assert.equal(wire._legendUnlinked, true);
  assert.equal(wire._soloDimmed, undefined);
});

test("identity is stable across runs, renewed when the result changes", () => {
  const first = applyBusinessObjectLegend([wall1, free], index);
  const second = applyBusinessObjectLegend([wall1, free], index);
  assert.equal(first[0], second[0]);
  assert.equal(first[1], second[1]);

  const otherIndex = buildBusinessObjectLegendIndex({
    businessObjects: objects.map((o) =>
      o.id === "q1" ? { ...o, color: "#00ff00" } : o
    ),
    rels,
  });
  const third = applyBusinessObjectLegend([wall1, free], otherIndex);
  assert.notEqual(third[0], first[0]);
  assert.equal(third[1], first[1]);
});

test("an annotation already dimmed by a solo stays so", () => {
  const dimmed = { ...wall1, _soloDimmed: true };
  assert.equal(applyBusinessObjectLegend([dimmed], index)[0], dimmed);
});

test("legend items: one per object shown on the plan, tree order", () => {
  const items = buildBusinessObjectLegendItems({
    index,
    annotations: [slab, free],
    listingName: "Quantités",
  });
  assert.deepEqual(items[0], { type: "listingName", name: "Quantités" });
  assert.deepEqual(
    items.slice(1).map((i) => [i.id, i.label, i.fillColor, i.fillType]),
    [["q1", "Béton", "#ff0000", "SOLID"]]
  );
  assert.deepEqual(
    buildBusinessObjectLegendItems({ index, annotations: [free] }),
    []
  );
});

test("legend items: parents as group titles, hidden objects dropped", () => {
  const tree = buildBusinessObjectLegendIndex({
    businessObjects: [
      { id: "g", label: "Gorge", unit: "ML", sortIndex: 0 },
      { id: "t", label: "Surface", isTitle: true, sortIndex: 1 },
      { id: "s1", label: "S1", unit: "M2", parentId: "t", sortIndex: 0 },
      {
        id: "s2",
        label: "S2",
        unit: "M2",
        parentId: "t",
        sortIndex: 1,
        hiddenInLegend: true,
      },
      { id: "p", label: "Parent", unit: "M2", sortIndex: 2 },
      { id: "c", label: "Child", unit: "M2", parentId: "p", sortIndex: 0 },
    ],
    rels: [
      { businessObjectId: "g", annotationId: "a1" },
      { businessObjectId: "s1", annotationId: "a1" },
      { businessObjectId: "s2", annotationId: "a1" },
      { businessObjectId: "c", annotationId: "a1" },
    ],
  });
  const read = (options) =>
    buildBusinessObjectLegendItems({
      index: tree,
      annotations: [{ id: "a1" }],
      ...options,
    }).map((i) => i.id ?? `${i.type}:${i.name ?? ""}`);
  assert.deepEqual(read(), [
    "g",
    "groupLabel:Surface",
    "s1",
    "groupDivider:",
    "p",
    "c",
  ]);
  assert.deepEqual(read({ includeHiddenInLegend: true }), [
    "g",
    "groupLabel:Surface",
    "s1",
    "s2",
    "groupDivider:",
    "p",
    "c",
  ]);
});
