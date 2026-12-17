import "fake-indexeddb/auto";
import Dexie from "dexie";
import test from "node:test";
import assert from "node:assert/strict";
import persistVectorImport from "./persistVectorImport.js";

function database(name) {
  const db = new Dexie(name);
  db.version(1).stores({
    baseMaps: "id",
    baseMapVersions: "id,baseMapId",
    files: "fileName",
  });
  return db;
}
const records = () => ({
  baseMap: {
    id: "map",
    fromDXF: true,
    dxf: { fileName: "source.dxf" },
  },
  versions: [{ id: "raster", baseMapId: "map" }],
  files: [
    {
      fileName: "source.dxf",
      fileArrayBuffer: new TextEncoder().encode("source").buffer,
    },
    { fileName: "vectors.kvec", fileArrayBuffer: new ArrayBuffer(8) },
  ],
});

test("commits and reloads the complete import including source bytes", async () => {
  const db = database("vector-success");
  try {
    await persistVectorImport(db, records());
    db.close();
    await db.open();
    assert.equal((await db.baseMaps.get("map")).fromDXF, true);
    assert.equal(await db.baseMapVersions.count(), 1);
    assert.equal(await db.files.count(), 2);
    assert.equal(
      new TextDecoder().decode(
        (await db.files.get("source.dxf")).fileArrayBuffer
      ),
      "source"
    );
  } finally {
    await db.delete();
  }
});

test("a late version write failure rolls back files and map", async () => {
  const db = database("dxf-rollback");
  try {
    const batch = records();
    batch.versions.push({ id: "raster" });
    await assert.rejects(persistVectorImport(db, batch));
    for (const table of db.tables)
      assert.equal(await table.count(), 0, table.name);
  } finally {
    await db.delete();
  }
});
