import test from "node:test";
import assert from "node:assert/strict";

import getBusinessObjectQtiesByTemplate from "./getBusinessObjectQtiesByTemplate.js";

const qties = (surface) => ({ enabled: true, surface, length: 0, count: 1 });

const a1 = { id: "a1", annotationTemplateId: "t1", qties: qties(10) };
const a2 = { id: "a2", annotationTemplateId: "t1", qties: qties(20) };
const a3 = { id: "a3", annotationTemplateId: "t2", qties: qties(5) };
const cell = {
  id: "c1",
  annotationTemplateId: "t1",
  isMeshCell: true,
  qties: qties(99),
};
const free = { id: "f1", annotationTemplateId: null, qties: qties(1) };

test("rows in first-seen order, mesh cells listed not counted", () => {
  const rows = getBusinessObjectQtiesByTemplate([a1, a3, cell, free, a2], {
    unit: "m²",
  });
  assert.deepEqual(
    rows.map((r) => r.annotationTemplateId),
    ["t1", "t2", null]
  );
  const t1 = rows[0];
  assert.equal(t1.annotationsCount, 2);
  assert.equal(t1.annotations.length, 3);
  assert.equal(t1.qties.surface, 30);
  assert.equal(t1.isLinkedByTemplate, false);
  // no relAnnotationIds option => null
  assert.equal(t1.relLinkedCount, null);
  assert.equal(t1.formula, null);
});

test("relLinkedCount with the option", () => {
  const rows = getBusinessObjectQtiesByTemplate(
    [a1, a2, a3],
    { unit: "m²" },
    { relAnnotationIds: new Set(["a1", "a3"]) }
  );
  assert.equal(rows[0].relLinkedCount, 1);
  assert.equal(rows[1].relLinkedCount, 1);
});

test("isLinkedByTemplate + empty row for a linked template without annotation", () => {
  const rows = getBusinessObjectQtiesByTemplate(
    [a1, a2],
    { unit: "m²", linkedTemplateIds: ["t1", "t9"] },
    { relAnnotationIds: new Set() }
  );
  assert.deepEqual(
    rows.map((r) => r.annotationTemplateId),
    ["t1", "t9"]
  );
  assert.equal(rows[0].isLinkedByTemplate, true);
  assert.equal(rows[0].relLinkedCount, 0);
  assert.equal(rows[1].isLinkedByTemplate, true);
  assert.equal(rows[1].annotationsCount, 0);
  assert.deepEqual(rows[1].annotations, []);
  assert.equal(rows[1].qties.surface, 0);
});

test("custom formula still reported", () => {
  const rows = getBusinessObjectQtiesByTemplate([a1], {
    unit: "m²",
    qtyFormulas: [{ annotationTemplateId: "t1", formula: "S * 2" }],
  });
  assert.equal(rows[0].formula, "S * 2");
  assert.equal(rows[0].qties.formula.value, 20);
});

test("painted parts feed the row of their linked template", () => {
  const part = (id, templateId, partType, value) => ({
    id,
    annotationTemplateId: templateId,
    hostAnnotationId: "a3",
    partType,
    surface: partType === "FACE" ? value : null,
    length: partType === "EDGE" ? value : null,
    isCounted: true,
    qtiesEnabled: true,
  });
  const rows = getBusinessObjectQtiesByTemplate(
    [a1],
    { id: "o1", unit: "ml", linkedTemplateIds: ["t1"] },
    {
      paintedParts: [
        part("p1", "t1", "EDGE", 4),
        part("p2", "t1", "FACE", 3),
        part("p3", "t2", "EDGE", 9),
      ],
    }
  );
  assert.equal(rows.length, 1);
  const [row] = rows;
  assert.equal(row.annotationsCount, 1);
  assert.equal(row.annotations.length, 1);
  assert.equal(row.paintedEdgesCount, 1);
  assert.equal(row.paintedFacesCount, 1);
  assert.equal(row.paintedAnnotations.length, 2);
  assert.equal(row.qties.length, 4);
  assert.equal(row.qties.surface, 13);
  assert.equal(row.qties.count, 1);
});
