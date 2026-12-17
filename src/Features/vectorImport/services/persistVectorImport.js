// Keep image decoding, rendering and all other non-IndexedDB work outside
// this transaction. A failed import must leave no partial map. The vectors
// are one of the `files` (the pack, utils/vectorPack.js).
export default async function persistVectorImport(
  db,
  { baseMap, versions, files }
) {
  await db.transaction(
    "rw",
    [db.baseMaps, db.baseMapVersions, db.files],
    async () => {
      await db.files.bulkAdd(files);
      await db.baseMaps.add(baseMap);
      await db.baseMapVersions.bulkAdd(versions);
    }
  );
}
