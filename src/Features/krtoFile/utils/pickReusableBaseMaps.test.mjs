import { test } from "node:test";
import assert from "node:assert/strict";

import pickReusableBaseMaps from "./pickReusableBaseMaps.js";

const TARGET = "project-target";

function buildExport() {
  return {
    data: {
      data: [
        {
          tableName: "listings",
          rows: [
            { id: "l-plans", projectId: "p-src" },
            { id: "l-annots", projectId: "p-src", scopeId: "s-src" },
          ],
        },
        {
          tableName: "baseMaps",
          rows: [
            {
              id: "bm-1",
              listingId: "l-plans",
              image: { fileName: "bm-1.png" },
            },
            {
              id: "bm-2",
              listingId: "l-plans",
              image: { fileName: "bm-2.png" },
            },
          ],
        },
        {
          tableName: "baseMapVersions",
          rows: [
            { id: "v-1", baseMapId: "bm-1", image: { fileName: "v-1.png" } },
            { id: "v-2", baseMapId: "bm-2", image: { fileName: "v-2.png" } },
          ],
        },
        {
          tableName: "annotations",
          rows: [
            { id: "a-1", baseMapId: "bm-1", listingId: "l-annots" },
            { id: "a-2", baseMapId: "bm-1", image: { fileName: "shared.png" } },
          ],
        },
        {
          tableName: "files",
          rows: [
            { fileName: "bm-1.png" },
            { fileName: "bm-2.png" },
            { fileName: "v-1.png" },
            { fileName: "v-2.png" },
            { fileName: "shared.png" },
          ],
        },
      ],
    },
  };
}

const rowsOf = (jsonData, tableName) =>
  jsonData.data.data.find((t) => t.tableName === tableName).rows;
const idsOf = (jsonData, tableName) =>
  rowsOf(jsonData, tableName).map((row) => row.id ?? row.fileName);

test("reuses a base map live in the target project", () => {
  const jsonData = buildExport();
  const result = pickReusableBaseMaps(jsonData, {
    targetProjectId: TARGET,
    localBaseMaps: [{ id: "bm-1", projectId: TARGET }, undefined],
    localListings: [{ id: "l-plans", projectId: TARGET }, undefined],
  });

  assert.deepEqual(result.reusedBaseMapIds, ["bm-1"]);
  assert.deepEqual(result.reusedListingIds, ["l-plans"]);
  assert.deepEqual(idsOf(jsonData, "baseMaps"), ["bm-2"]);
  assert.deepEqual(idsOf(jsonData, "baseMapVersions"), ["v-2"]);
  assert.deepEqual(idsOf(jsonData, "listings"), ["l-annots"]);
  assert.deepEqual(idsOf(jsonData, "files"), [
    "bm-2.png",
    "v-2.png",
    "shared.png",
  ]);
  // annotations are untouched: their baseMapId keeps pointing at bm-1
  assert.equal(rowsOf(jsonData, "annotations").length, 2);
});

test("copies everything into another project", () => {
  const jsonData = buildExport();
  const result = pickReusableBaseMaps(jsonData, {
    targetProjectId: TARGET,
    localBaseMaps: [{ id: "bm-1", projectId: "p-src" }, undefined],
    localListings: [{ id: "l-plans", projectId: "p-src" }],
  });

  assert.deepEqual(result.reusedBaseMapIds, []);
  assert.deepEqual(idsOf(jsonData, "baseMaps"), ["bm-1", "bm-2"]);
  assert.equal(rowsOf(jsonData, "files").length, 5);
});

test("does not reuse a deleted base map", () => {
  const jsonData = buildExport();
  const result = pickReusableBaseMaps(jsonData, {
    targetProjectId: TARGET,
    localBaseMaps: [{ id: "bm-1", projectId: TARGET, deletedAt: "2026-01-01" }],
    localListings: [{ id: "l-plans", projectId: TARGET }],
  });

  assert.deepEqual(result.reusedBaseMapIds, []);
  assert.deepEqual(idsOf(jsonData, "baseMaps"), ["bm-1", "bm-2"]);
});

test("keeps the listing row when the local listing is gone", () => {
  const jsonData = buildExport();
  const result = pickReusableBaseMaps(jsonData, {
    targetProjectId: TARGET,
    localBaseMaps: [{ id: "bm-1", projectId: TARGET }],
    localListings: [{ id: "l-plans", projectId: TARGET, deletedAt: "x" }],
  });

  assert.deepEqual(result.reusedBaseMapIds, ["bm-1"]);
  assert.deepEqual(result.reusedListingIds, []);
  assert.deepEqual(idsOf(jsonData, "listings"), ["l-plans", "l-annots"]);
});

test("keeps a file a kept row still references", () => {
  const jsonData = buildExport();
  rowsOf(jsonData, "baseMaps")[0].thumbnail = { fileName: "shared.png" };
  const result = pickReusableBaseMaps(jsonData, {
    targetProjectId: TARGET,
    localBaseMaps: [{ id: "bm-1", projectId: TARGET }],
    localListings: [],
  });

  assert.ok(!result.droppedFileNames.includes("shared.png"));
  assert.ok(idsOf(jsonData, "files").includes("shared.png"));
});
