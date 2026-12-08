import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { bumpSnapIndexEpoch } from "Features/threedEditor/threedEditorSlice";

const SAME = 1e-4;

// Point rows (db.points, normalized) of a zone standing on the abscissa `x`.
async function getEdgePointIds(zoneId, x) {
  const zone = await db.annotations.get(zoneId);
  const ids = (zone?.points ?? []).map((p) => p.id);
  const rows = (await db.points.bulkGet(ids)).filter(Boolean);
  return rows.filter((row) => Math.abs(row.x - x) < SAME).map((row) => row.id);
}

/**
 * Slides vertical edges of offset bands along the base map image: every
 * point of `zoneId` standing on `fromX` goes to `toX` (normalized abscissas).
 * A breakpoint shared by two bands passes both edges. One undo step.
 *
 * @param {Array<{zoneId: string, fromX: number, toX: number}>} edges
 */
export default async function updateOffsetZoneBandEdgesService({
  edges,
  dispatch,
}) {
  const updates = [];
  for (const edge of edges ?? []) {
    if (!Number.isFinite(edge?.toX)) continue;
    const ids = await getEdgePointIds(edge.zoneId, edge.fromX);
    for (const id of ids) updates.push({ key: id, changes: { x: edge.toX } });
  }
  if (updates.length === 0) return { ok: false };
  await withUndoGroup(() => db.points.bulkUpdate(updates));
  dispatch?.(triggerAnnotationsUpdate());
  dispatch?.(bumpSnapIndexEpoch());
  return { ok: true };
}
