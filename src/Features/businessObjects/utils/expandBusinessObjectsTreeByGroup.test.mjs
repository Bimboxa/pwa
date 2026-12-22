import test from "node:test";
import assert from "node:assert/strict";

import expandBusinessObjectsTreeByGroup from "./expandBusinessObjectsTreeByGroup.js";
import { getBusinessObjectsTreeDisplayMeta } from "./buildBusinessObjectsTree.js";

const surface = (value) => ({ count: 1, length: 0, surface: value });
const length = (value) => ({ count: 1, length: value, surface: 0 });

const annotationGroups = [
  { id: "g1", name: "Fosse 1m x 1m" },
  { id: "g2", name: "Fosse 2m x 2m" },
];

// rows as [number, label, groupRole | null]
const describe = (rows) => {
  const metas = getBusinessObjectsTreeDisplayMeta(rows);
  return rows.map((row, i) => [
    metas[i].number,
    row.label ?? row.businessObject.label,
    row.groupRole ?? null,
  ]);
};

test("split title: the groups are one more rank, the real rows are not repeated", () => {
  const fosse = {
    id: "fosse",
    label: "Fosse",
    isTitle: true,
    splitByGroup: true,
  };
  const sol = { id: "sol", label: "Sol", unit: "m²" };
  const gorge = { id: "gorge", label: "Gorge", unit: "ml" };
  const rows = expandBusinessObjectsTreeByGroup(
    [
      { businessObject: { id: "jd", label: "JD", unit: "ml" }, depth: 0 },
      { businessObject: fosse, depth: 0 },
      { businessObject: sol, depth: 1 },
      { businessObject: gorge, depth: 1 },
      {
        businessObject: { id: "can", label: "Caniveau", unit: "ml" },
        depth: 0,
      },
    ],
    {
      qtiesByGroupKeyByObjectId: {
        sol: { g1: surface(1), g2: surface(4) },
        gorge: { g2: length(8) },
      },
      annotationGroups,
    }
  );
  assert.deepEqual(describe(rows), [
    ["1", "JD", null],
    ["2", "Fosse", null],
    ["2.1", "Fosse 1m x 1m", "HEADER"],
    ["2.1.1", "Sol", "ITEM"],
    ["2.2", "Fosse 2m x 2m", "HEADER"],
    ["2.2.1", "Sol", "ITEM"],
    ["2.2.2", "Gorge", "ITEM"],
    ["3", "Caniveau", null],
  ]);
  // unique keys, the group quantities on the items, the title on the headers
  assert.equal(new Set(rows.map((r) => r.rowKey)).size, rows.length);
  assert.deepEqual(rows[3].qties, surface(1));
  assert.equal(rows[3].businessObject, sol);
  assert.equal(rows[2].businessObject, fosse);
  assert.equal(rows[2].isTitle, true);
  assert.equal(rows[2].group.key, "g1");
});

test("split title without any quantity: the real rows stay", () => {
  const rows = expandBusinessObjectsTreeByGroup(
    [
      {
        businessObject: {
          id: "t",
          label: "Fosse",
          isTitle: true,
          splitByGroup: true,
        },
        depth: 0,
      },
      { businessObject: { id: "sol", label: "Sol", unit: "m²" }, depth: 1 },
    ],
    { qtiesByGroupKeyByObjectId: {}, annotationGroups }
  );
  assert.deepEqual(describe(rows), [
    ["1", "Fosse", null],
    ["1.1", "Sol", null],
  ]);
});

test("sub titles are skipped under a group: no gap in the ranks", () => {
  const rows = expandBusinessObjectsTreeByGroup(
    [
      {
        businessObject: {
          id: "t",
          label: "Fosse",
          isTitle: true,
          splitByGroup: true,
        },
        depth: 0,
      },
      { businessObject: { id: "sub", label: "Sub", isTitle: true }, depth: 1 },
      { businessObject: { id: "paroi", label: "Paroi", unit: "m²" }, depth: 2 },
      { businessObject: { id: "sol", label: "Sol", unit: "m²" }, depth: 1 },
    ],
    {
      qtiesByGroupKeyByObjectId: {
        paroi: { g1: surface(8) },
        sol: { g1: surface(1) },
      },
      annotationGroups,
    }
  );
  assert.deepEqual(describe(rows), [
    ["1", "Fosse", null],
    ["1.1", "Fosse 1m x 1m", "HEADER"],
    ["1.1.1", "Paroi", "ITEM"],
    ["1.1.2", "Sol", "ITEM"],
  ]);
});

test("split object: its groups come before its children, « Sans groupe » last", () => {
  const rows = expandBusinessObjectsTreeByGroup(
    [
      {
        businessObject: {
          id: "sol",
          label: "Sol",
          unit: "m²",
          splitByGroup: true,
        },
        depth: 0,
      },
      {
        businessObject: { id: "child", label: "Détail", unit: "m²" },
        depth: 1,
      },
    ],
    {
      qtiesByGroupKeyByObjectId: { sol: { "": surface(3), g2: surface(4) } },
      annotationGroups,
    }
  );
  assert.deepEqual(describe(rows), [
    ["1", "Sol", null],
    ["1.1", "Fosse 2m x 2m", "ITEM"],
    ["1.2", "Sans groupe", "ITEM"],
    ["1.3", "Détail", null],
  ]);
  assert.equal(rows[2].group.key, "");
  assert.equal(rows[2].isTitle, false);
});

test("no split flag: the tree is untouched", () => {
  const tree = [{ businessObject: { id: "a", label: "A" }, depth: 0 }];
  assert.deepEqual(expandBusinessObjectsTreeByGroup(tree), [
    { ...tree[0], rowKey: "a" },
  ]);
});
