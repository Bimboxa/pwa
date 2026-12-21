import test from "node:test";
import assert from "node:assert/strict";

import getBusinessObjectGroupQtyRows from "./getBusinessObjectGroupQtyRows.js";

const qties = (surface) => ({ count: 1, length: 0, surface });

test("rows follow the groups order, then the no-group row", () => {
  const rows = getBusinessObjectGroupQtyRows({
    unit: "m²",
    qtiesByGroupKey: { g2: qties(20), "": qties(5), g1: qties(10) },
    annotationGroups: [
      { id: "g1", name: "RDC" },
      { id: "g3", name: "Vide" },
      { id: "g2", name: "R+1" },
    ],
  });
  assert.deepEqual(
    rows.map((r) => [r.name, r.value, r.isNoGroup]),
    [
      ["RDC", 10, false],
      ["R+1", 20, false],
      ["Sans groupe", 5, true],
    ]
  );
});

test("no breakdown: no rows", () => {
  assert.deepEqual(getBusinessObjectGroupQtyRows({ unit: "m²" }), []);
  assert.deepEqual(
    getBusinessObjectGroupQtyRows({
      unit: null,
      qtiesByGroupKey: { "": qties(1) },
    }),
    []
  );
});
