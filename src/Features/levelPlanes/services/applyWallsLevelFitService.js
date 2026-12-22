import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

// Writes the per-vertex offsets computed by computeWallsLevelFit on the wall
// rows: `annotation.points[i].offsetBottom / offsetTop` (the coordinates in
// db.points are untouched). One transaction, one undo step.
/**
 * @param {Array<{wallId: string, offsetsByPointId: Object}>} updates
 * @returns {Promise<number>} number of walls written
 */
export default async function applyWallsLevelFitService(updates) {
  if (!updates?.length) return 0;
  let count = 0;
  await withUndoGroup(() =>
    db.transaction("rw", db.annotations, async () => {
      for (const { wallId, offsetsByPointId } of updates) {
        const row = await db.annotations.get(wallId);
        if (!row || row.deletedAt || !Array.isArray(row.points)) continue;
        const points = row.points.map((ref) => {
          const offsets = offsetsByPointId[ref?.id];
          return offsets ? { ...ref, ...offsets } : ref;
        });
        await db.annotations.update(wallId, { points });
        count += 1;
      }
    })
  );
  return count;
}
