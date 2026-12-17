// Keep image decoding, rendering and all other non-IndexedDB work outside
// this transaction. A failed import must leave no partial map.
export default async function persistVectorImport(
  db,
  { baseMap, versions, files, points, annotations }
) {
  await db.transaction(
    "rw",
    [db.baseMaps, db.baseMapVersions, db.files, db.points, db.annotations],
    async () => {
      await db.files.bulkAdd(files);
      await db.baseMaps.add(baseMap);
      await db.baseMapVersions.bulkAdd(versions);
      if (points.length) await db.points.bulkAdd(points);
      await db.annotations.bulkAdd(annotations);
    }
  );
}
