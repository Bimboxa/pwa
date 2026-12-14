import test from "node:test";
import assert from "node:assert/strict";

import {
  buildBusinessObjectsQuickTextDiff,
  parseBusinessObjectsQuickText,
  serializeBusinessObjectsToQuickText,
} from "./businessObjectsQuickText.js";

const listing = { id: "listing1", projectId: "project1", scopeId: "scope1" };

const OBJECTS = [
  { id: "a", label: "Gros œuvre", isTitle: true, unit: null, sortIndex: "a0" },
  { id: "b", parentId: "a", label: "Voiles", unit: "S", sortIndex: "a0" },
  { id: "c", parentId: "a", label: "Joints", unit: "ml", sortIndex: "a1" },
  { id: "d", parentId: "c", label: "Gorge", unit: "ml", sortIndex: "a0" },
  { id: "e", label: "Surface", unit: "m²", sortIndex: "a1", color: "#ff0000" },
];

const TEXT = [
  "[1] Gros œuvre []",
  "\t[1.1] Voiles (m²)",
  "\t[1.2] Joints (ml)",
  "\t\t[1.2.1] Gorge (ml)",
  "[2] Surface (m²)",
].join("\n");

function diffOf(text, lineColors) {
  const { refToId } = serializeBusinessObjectsToQuickText(OBJECTS);
  return buildBusinessObjectsQuickTextDiff({
    listing,
    businessObjects: OBJECTS,
    lines: parseBusinessObjectsQuickText(text),
    lineColors,
    refToId,
    hasColor: Boolean(lineColors),
  });
}

test("serializes with the hierarchical numbers as references", () => {
  const { text, refToId, colorByRef } =
    serializeBusinessObjectsToQuickText(OBJECTS);
  assert.equal(text, TEXT);
  assert.deepEqual(refToId, {
    1: "a",
    1.1: "b",
    1.2: "c",
    "1.2.1": "d",
    2: "e",
  });
  assert.deepEqual(colorByRef, { 2: "#ff0000" });
});

test("parses one entry per line, references apart from title suffixes", () => {
  const lines = parseBusinessObjectsQuickText(
    ["[1] A [m²]", "", "\tB (ml)", "[2]", "[1.3.1] C"].join("\n")
  );
  assert.deepEqual(
    lines.map((l) => [l.kind, l.ref, l.label, l.unit, l.isTitle, l.error]),
    [
      ["OBJECT", "1", "A", "m²", true, null],
      ["BLANK", null, "", null, false, null],
      ["OBJECT", null, "B", "ml", false, null],
      ["OBJECT", "2", "", null, false, "libellé manquant"],
      ["OBJECT", "1.3.1", "C", null, false, null],
    ]
  );
  assert.equal(lines[2].parentLineIndex, 0);
});

test("round trip yields no change", () => {
  const diff = diffOf(TEXT);
  assert.equal(diff.hasChanges, false);
  assert.deepEqual(diff.errors, []);
});

test("rename, unit and title are patched by reference", () => {
  const diff = diffOf(
    TEXT.replace("[1.1] Voiles (m²)", "[1.1] Voiles BA [kg]")
  );
  assert.deepEqual(diff.plan.updates, [
    { id: "b", patch: { label: "Voiles BA", unit: "kg", isTitle: true } },
  ]);
  assert.equal(diff.counts.renamed, 1);
});

test("a line without reference is created under its parent line", () => {
  const diff = diffOf(`${TEXT}\n\tPlinthe (ml)\nÉtude`);
  const [plinthe, etude] = diff.plan.additions;
  assert.equal(plinthe.parentId, "e");
  assert.equal(plinthe.color, "#ff0000");
  assert.equal(plinthe.listingId, "listing1");
  assert.equal(etude.parentId, null);
  assert.equal(etude.unit, null);
  assert.ok(etude.sortIndex > "a1");
  assert.deepEqual(diff.plan.updates, []);
  assert.equal(diff.counts.created, 2);
});

test("indentation moves an object", () => {
  const diff = diffOf(TEXT.replace("\t\t[1.2.1]", "[1.2.1]"));
  assert.equal(diff.counts.moved, 1);
  const { patch } = diff.plan.updates.find((u) => u.id === "d");
  assert.equal(patch.parentId, null);
  assert.ok(patch.sortIndex > "a0" && patch.sortIndex < "a1");
});

test("a removed line deletes nothing", () => {
  const diff = diffOf(
    ["[1] Gros œuvre []", "\t[1.2] Joints (ml)", "\t\t[1.2.1] Gorge (ml)"].join(
      "\n"
    )
  );
  assert.equal(diff.hasChanges, false);
  assert.deepEqual(diff.plan.deletionIds, []);
});

test("new objects go after the siblings left out of the text", () => {
  const diff = diffOf("Nouveau (u)");
  assert.ok(diff.plan.additions[0].sortIndex > "a1");
});

test("line colours recolour existing objects and colour new ones", () => {
  const colors = ["#111111", null, null, null, "#FF0000", "#222222"];
  const diff = diffOf(`${TEXT}\nNouveau`, colors);
  assert.deepEqual(diff.plan.updates, [
    { id: "a", patch: { color: "#111111" } },
  ]);
  assert.equal(diff.plan.additions[0].color, "#222222");
  assert.equal(diff.counts.recolored, 1);
});

test("unknown and duplicated references are errors", () => {
  const diff = diffOf(["[9] X", "[2] Surface (m²)", "[2] Bis"].join("\n"));
  assert.deepEqual(
    diff.errors.map((e) => e.lineIndex),
    [0, 2]
  );
  assert.equal(diff.hasChanges, false);
});
