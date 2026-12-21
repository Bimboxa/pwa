import test from "node:test";
import assert from "node:assert/strict";

import buildBusinessObjectRowsFromLibrary from "./buildBusinessObjectRowsFromLibrary.js";
import buildBusinessObjectsLibraryFromListing from "./buildBusinessObjectsLibraryFromListing.js";

const listing = { id: "L1", projectId: "P1", scopeId: "S1" };

function idFactory() {
  let i = 0;
  return () => `id_${++i}`;
}

test("rows carry tag links, units and parent links", () => {
  const rows = buildBusinessObjectRowsFromLibrary({
    listing,
    newId: idFactory(),
    items: [
      { ref: "T", label: "Cuvelage", isTitle: true },
      {
        ref: "SOL",
        parentRef: "T",
        label: "Sol",
        unit: "m²",
        tagLinks: [{ tagKey: "CUVELAGE:SURFACE_SOL", formula: "" }],
      },
      {
        ref: "G",
        parentRef: "T",
        label: "Gorges",
        unit: "ml",
        color: "#ff0000",
        tagLinks: [{ tagKey: "CUVELAGE:POINT_GORGE_V", formula: " L * 2 " }],
      },
      { label: "" },
    ],
  });

  assert.equal(rows.length, 3);
  const [title, sol, gorges] = rows;
  assert.equal(title.isTitle, true);
  assert.equal(title.tagLinks, undefined);
  assert.equal(sol.parentId, title.id);
  assert.equal(sol.listingId, "L1");
  assert.equal(sol.scopeId, "S1");
  assert.equal(sol.unit, "m²");
  assert.deepEqual(sol.tagLinks, [
    { tagKey: "CUVELAGE:SURFACE_SOL", formula: "" },
  ]);
  assert.deepEqual(gorges.tagLinks, [
    { tagKey: "CUVELAGE:POINT_GORGE_V", formula: "L * 2" },
  ]);
  assert.equal(gorges.color, "#ff0000");
  assert.ok(sol.sortIndex < gorges.sortIndex);
  assert.equal(sol.linkedTemplateIds, undefined);
});

test("a listing round-trips through a favorite", () => {
  const library = buildBusinessObjectsLibraryFromListing({
    listing: { id: "L0", name: "Métré", businessObjectType: "QUANTITY" },
    businessObjects: [
      {
        id: "b",
        parentId: "a",
        label: "Sol",
        unit: "m²",
        sortIndex: "5",
        linkedTemplateIds: ["tpl"],
        tagLinks: [{ tagKey: "CUVELAGE:SURFACE_SOL", formula: "" }],
      },
      { id: "a", label: "Titre", isTitle: true, sortIndex: "5" },
      { id: "c", label: "Supprimé", deletedAt: "2026-01-01", sortIndex: "1" },
      { id: "d", parentId: "c", label: "Orphelin", sortIndex: "9" },
    ],
  });

  assert.equal(library.sourceListingId, "L0");
  assert.equal(library.typeKey, "QUANTITY");
  assert.deepEqual(
    library.items.map((i) => [i.ref, i.parentRef ?? null]),
    [
      ["a", null],
      ["b", "a"],
      ["d", null],
    ]
  );
  assert.equal(library.items[1].linkedTemplateIds, undefined);

  const rows = buildBusinessObjectRowsFromLibrary({
    listing,
    items: library.items,
    newId: idFactory(),
  });
  assert.equal(rows.length, 3);
  assert.equal(rows[1].parentId, rows[0].id);
  assert.deepEqual(rows[1].tagLinks, [
    { tagKey: "CUVELAGE:SURFACE_SOL", formula: "" },
  ]);
});

test("splitByGroup is carried on object rows only", () => {
  let n = 0;
  const rows = buildBusinessObjectRowsFromLibrary({
    listing: { id: "l1", projectId: "p1" },
    items: [
      { ref: "T", label: "Fosse", isTitle: true, splitByGroup: true },
      {
        ref: "A",
        parentRef: "T",
        label: "Surface",
        unit: "m²",
        splitByGroup: true,
      },
      { ref: "B", parentRef: "T", label: "Gorge", unit: "ml" },
    ],
    newId: () => `id${++n}`,
  });
  const byLabel = Object.fromEntries(rows.map((r) => [r.label, r]));
  assert.equal(byLabel.Surface.splitByGroup, true);
  assert.equal(byLabel.Gorge.splitByGroup, undefined);
  assert.equal(byLabel.Fosse.splitByGroup, undefined);
});
