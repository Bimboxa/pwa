import test from "node:test";
import assert from "node:assert/strict";

import computeBusinessObjectQties from "./computeBusinessObjectQties.js";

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
const annotations = [a1, a2, a3, cell];

test("rels only: unchanged behavior", () => {
  const { qtiesByObjectId, annotationsByObjectId, mainRelsByObjectId } =
    computeBusinessObjectQties({
      rels: [
        { id: "r1", annotationId: "a1", businessObjectId: "o1", isMain: true },
        { id: "r2", annotationId: "c1", businessObjectId: "o1" },
      ],
      annotations,
      businessObjects: [{ id: "o1", unit: "m²" }],
    });
  assert.equal(qtiesByObjectId.o1.surface, 10);
  assert.equal(qtiesByObjectId.o1.count, 1);
  assert.deepEqual(
    annotationsByObjectId.o1.map((a) => a.id),
    ["a1"]
  );
  assert.equal(mainRelsByObjectId.o1.length, 1);
});

test("template link: every annotation of the template counted once", () => {
  const { qtiesByObjectId, annotationsByObjectId, mainRelsByObjectId } =
    computeBusinessObjectQties({
      rels: [
        { id: "r1", annotationId: "a1", businessObjectId: "o1", isMain: true },
      ],
      annotations,
      businessObjects: [{ id: "o1", unit: "m²", linkedTemplateIds: ["t1"] }],
    });
  // a1 (rel + template) + a2 (template), the mesh cell skipped
  assert.equal(qtiesByObjectId.o1.surface, 30);
  assert.equal(qtiesByObjectId.o1.count, 2);
  assert.deepEqual(annotationsByObjectId.o1.map((a) => a.id).sort(), [
    "a1",
    "a2",
  ]);
  // the main rel is still reported
  assert.equal(mainRelsByObjectId.o1[0].id, "r1");
});

test("template link + custom formula per annotation", () => {
  const { qtiesByObjectId } = computeBusinessObjectQties({
    rels: [],
    annotations,
    businessObjects: [
      {
        id: "o1",
        unit: "m²",
        linkedTemplateIds: ["t1", "t2"],
        qtyFormulas: [{ annotationTemplateId: "t1", formula: "S * 1.1" }],
      },
    ],
  });
  const q = qtiesByObjectId.o1;
  assert.equal(q.surface, 35);
  // formula share: t1 annotations (10 + 20) × 1.1
  assert.equal(q.formula.surface, 30);
  assert.ok(Math.abs(q.formula.value - 33) < 1e-9);
});

test("template link + constant formula counted once per template", () => {
  const { qtiesByObjectId } = computeBusinessObjectQties({
    rels: [],
    annotations,
    businessObjects: [
      {
        id: "o1",
        unit: "m²",
        linkedTemplateIds: ["t1"],
        qtyFormulas: [{ annotationTemplateId: "t1", formula: "100" }],
      },
    ],
  });
  assert.equal(qtiesByObjectId.o1.formula.value, 100);
  assert.equal(qtiesByObjectId.o1.formula.surface, 30);
});

test("stale template id: nothing counted", () => {
  const { qtiesByObjectId } = computeBusinessObjectQties({
    rels: [],
    annotations,
    businessObjects: [{ id: "o1", unit: "m²", linkedTemplateIds: ["gone"] }],
  });
  assert.equal(qtiesByObjectId.o1, undefined);
});

test("template link: an excluded annotation leaves the sum", () => {
  const { qtiesByObjectId, annotationsByObjectId } = computeBusinessObjectQties(
    {
      rels: [],
      annotations,
      businessObjects: [
        {
          id: "o1",
          unit: "m²",
          linkedTemplateIds: ["t1"],
          excludedAnnotationIds: ["a2"],
        },
      ],
    }
  );
  assert.equal(qtiesByObjectId.o1.surface, 10);
  assert.deepEqual(
    annotationsByObjectId.o1.map((a) => a.id),
    ["a1"]
  );
});

// parts painted with a template ("Pinceau", resolvePaintedParts items)
const painted = (id, templateId, partType, value, extra = {}) => ({
  id,
  annotationTemplateId: templateId,
  hostAnnotationId: "a3",
  partType,
  surface: partType === "FACE" ? value : null,
  length: partType === "EDGE" ? value : null,
  isCounted: true,
  qtiesEnabled: true,
  ...extra,
});
const paintedParts = [
  painted("p1", "t1", "EDGE", 4),
  painted("p2", "t1", "EDGE", 6),
  painted("p3", "t1", "FACE", 7),
  painted("orphan", "t1", "EDGE", 50, { isCounted: false }),
  painted("unscaled", "t1", "EDGE", 50, { qtiesEnabled: false }),
  painted("other", "t9", "EDGE", 50),
];

test("template link: painted parts of the template are counted", () => {
  const { qtiesByObjectId, annotationsByObjectId, paintedPartsByObjectId } =
    computeBusinessObjectQties({
      rels: [],
      annotations,
      businessObjects: [{ id: "o1", unit: "ml", linkedTemplateIds: ["t1"] }],
      paintedParts,
    });
  assert.equal(qtiesByObjectId.o1.length, 10);
  assert.equal(qtiesByObjectId.o1.surface, 37);
  // a painted part is neither a unit nor a linked annotation
  assert.equal(qtiesByObjectId.o1.count, 2);
  assert.equal(annotationsByObjectId.o1.length, 2);
  assert.deepEqual(
    paintedPartsByObjectId.o1.map((p) => p.id),
    ["p1", "p2", "p3"]
  );
});

test("painted parts only: the object still gets quantities", () => {
  const { qtiesByObjectId } = computeBusinessObjectQties({
    rels: [],
    annotations: [a3],
    businessObjects: [{ id: "o1", unit: "ml", linkedTemplateIds: ["t1"] }],
    paintedParts,
  });
  assert.equal(qtiesByObjectId.o1.length, 10);
  assert.equal(qtiesByObjectId.o1.count, 0);
});

test("painted parts need the template link (rels do not bring them)", () => {
  const { qtiesByObjectId, paintedPartsByObjectId } =
    computeBusinessObjectQties({
      rels: [{ id: "r1", businessObjectId: "o1", annotationId: "a1" }],
      annotations,
      businessObjects: [{ id: "o1", unit: "ml" }],
      paintedParts,
    });
  assert.equal(qtiesByObjectId.o1.length, 0);
  assert.equal(paintedPartsByObjectId.o1, undefined);
});

test("painted parts follow the custom formula of their template", () => {
  const { qtiesByObjectId } = computeBusinessObjectQties({
    rels: [],
    annotations: [a3],
    businessObjects: [
      {
        id: "o1",
        unit: "ml",
        linkedTemplateIds: ["t1"],
        qtyFormulas: [{ annotationTemplateId: "t1", formula: "L * 2" }],
      },
    ],
    paintedParts,
  });
  assert.equal(qtiesByObjectId.o1.formula.value, 20);
  assert.equal(qtiesByObjectId.o1.formula.length, 10);
});

test("splitByGroup: quantities broken down per annotation group", () => {
  const g1 = { ...a1, annotationGroupId: "g1" };
  const g2 = { ...a2, annotationGroupId: "g2" };
  const gone = { ...a3, annotationGroupId: "deleted" };
  const rels = [
    { id: "r1", annotationId: "a1", businessObjectId: "o1" },
    { id: "r2", annotationId: "a2", businessObjectId: "o1" },
    { id: "r3", annotationId: "a3", businessObjectId: "o1" },
    { id: "r4", annotationId: "a1", businessObjectId: "o2" },
  ];
  const { qtiesByObjectId, qtiesByGroupKeyByObjectId } =
    computeBusinessObjectQties({
      rels,
      annotations: [g1, g2, gone],
      businessObjects: [
        { id: "o1", unit: "m²", splitByGroup: true },
        { id: "o2", unit: "m²" },
      ],
      annotationGroups: [{ id: "g1" }, { id: "g2" }],
    });
  assert.equal(qtiesByObjectId.o1.surface, 35);
  assert.equal(qtiesByGroupKeyByObjectId.o1.g1.surface, 10);
  assert.equal(qtiesByGroupKeyByObjectId.o1.g2.surface, 20);
  // a group that no longer exists reads as "no group"
  assert.equal(qtiesByGroupKeyByObjectId.o1[""].surface, 5);
  assert.equal(qtiesByGroupKeyByObjectId.o1.deleted, undefined);
  // not flagged: no breakdown
  assert.equal(qtiesByGroupKeyByObjectId.o2, undefined);
});

test("splitByGroup on a parent: its descendants are broken down too", () => {
  const { qtiesByGroupKeyByObjectId } = computeBusinessObjectQties({
    rels: [
      { businessObjectId: "sol", annotationId: "a1" },
      { businessObjectId: "sol", annotationId: "a2" },
      { businessObjectId: "other", annotationId: "a1" },
    ],
    annotations: [
      {
        id: "a1",
        annotationGroupId: "g1",
        qties: { enabled: true, count: 1, length: 0, surface: 10 },
      },
      {
        id: "a2",
        qties: { enabled: true, count: 1, length: 0, surface: 5 },
      },
    ],
    businessObjects: [
      { id: "fosse", isTitle: true, splitByGroup: true },
      { id: "sol", parentId: "fosse", unit: "m²" },
      { id: "other", unit: "m²" },
    ],
    annotationGroups: [{ id: "g1", name: "Fosse 1m x 1m x ht. 2m" }],
  });
  assert.equal(qtiesByGroupKeyByObjectId.sol.g1.surface, 10);
  assert.equal(qtiesByGroupKeyByObjectId.sol[""].surface, 5);
  assert.equal(qtiesByGroupKeyByObjectId.other, undefined);
});
