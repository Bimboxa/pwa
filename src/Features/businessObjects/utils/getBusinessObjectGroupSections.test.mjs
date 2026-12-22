import test from "node:test";
import assert from "node:assert/strict";

import getBusinessObjectGroupSections from "./getBusinessObjectGroupSections.js";

const surface = (value) => ({ count: 1, length: 0, surface: value });
const length = (value) => ({ count: 1, length: value, surface: 0 });

test("one section per group, the descendants listed in tree order", () => {
  const sections = getBusinessObjectGroupSections({
    descendants: [
      { businessObject: { id: "sol", label: "Sol", unit: "m²" }, depth: 0 },
      { businessObject: { id: "t", label: "Sub", isTitle: true }, depth: 0 },
      { businessObject: { id: "paroi", label: "Paroi", unit: "m²" }, depth: 1 },
      { businessObject: { id: "gorge", label: "Gorge", unit: "ml" }, depth: 0 },
    ],
    qtiesByGroupKeyByObjectId: {
      sol: { g2: surface(4), "": surface(3), g1: surface(1) },
      paroi: { g1: surface(8) },
      gorge: { g1: length(4), g2: length(8) },
    },
    annotationGroups: [
      { id: "g1", name: "Fosse 1m x 1m x ht. 2m" },
      { id: "g2", name: "Fosse 2m x 2m x ht. 1m" },
    ],
  });
  assert.deepEqual(
    sections.map((s) => [
      s.name,
      s.rows.map((r) => [r.label, r.depth, r.value]),
    ]),
    [
      [
        "Fosse 1m x 1m x ht. 2m",
        [
          ["Sol", 0, 1],
          ["Paroi", 1, 8],
          ["Gorge", 0, 4],
        ],
      ],
      [
        "Fosse 2m x 2m x ht. 1m",
        [
          ["Sol", 0, 4],
          ["Gorge", 0, 8],
        ],
      ],
      ["Sans groupe", [["Sol", 0, 3]]],
    ]
  );
});

test("nothing to break down: no section", () => {
  assert.deepEqual(getBusinessObjectGroupSections(), []);
  assert.deepEqual(
    getBusinessObjectGroupSections({
      descendants: [
        { businessObject: { id: "a", label: "A", unit: "m²" }, depth: 0 },
      ],
      qtiesByGroupKeyByObjectId: {},
      annotationGroups: [{ id: "g1", name: "G1" }],
    }),
    []
  );
});
