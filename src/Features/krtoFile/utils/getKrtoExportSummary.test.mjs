import { test } from "node:test";
import assert from "node:assert/strict";

import getKrtoExportSummary from "./getKrtoExportSummary.js";

test("summarizes a Krto export", () => {
  const summary = getKrtoExportSummary({
    data: {
      data: [
        { tableName: "projects", rows: [{ id: "p", name: "Chantier" }] },
        {
          tableName: "scopes",
          rows: [{ id: "s", name: "Métré", configurationKey: "ITE" }],
        },
        {
          tableName: "listings",
          rows: [
            { id: "l1", scopeId: "s", name: "Repérage" },
            { id: "l2", scopeId: "s", name: "Vide" },
            { id: "l3", name: "Plans" },
            { id: "l4", scopeId: "s", name: "Supprimée", deletedAt: "x" },
          ],
        },
        {
          tableName: "annotationTemplates",
          rows: [
            { id: "t1", listingId: "l1" },
            { id: "t2", listingId: "l1", deletedAt: "x" },
          ],
        },
        { tableName: "annotations", rows: [{ id: "a1" }, { id: "a2" }] },
        { tableName: "baseMaps", rows: [{ id: "b1" }] },
        { tableName: "relsScopeListing", rows: [{ id: "r1" }] },
      ],
    },
  });

  assert.deepEqual(summary.scope, {
    id: "s",
    name: "Métré",
    configurationKey: "ITE",
  });
  assert.equal(summary.projectName, "Chantier");
  assert.deepEqual(summary.counts, {
    baseMaps: 1,
    listings: 2,
    templates: 1,
    annotations: 2,
  });
  assert.equal(summary.linkedListingsCount, 1);
  assert.deepEqual(
    summary.libraries.map((l) => [l.key, l.name, l.templates.length]),
    [["l1", "Repérage", 1]]
  );
});

test("handles an export without a scope", () => {
  const summary = getKrtoExportSummary({ data: { data: [] } });
  assert.equal(summary.scope, null);
  assert.deepEqual(summary.libraries, []);
});
