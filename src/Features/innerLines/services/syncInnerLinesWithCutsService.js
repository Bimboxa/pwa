import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import clipInnerLinesToRegion, {
  snapshotInnerLines,
} from "../utils/clipInnerLinesToRegion";
import extendInnerLinesAfterCutRemoval from "../utils/extendInnerLinesAfterCutRemoval";
import { getValidInnerLines } from "../utils/getInnerLineEdges";
import syncAutoInnerLinesService from "./syncAutoInnerLinesService";

// Keeps the inner lines of a POLYGON in step with its openings:
//   - a cut was added (or an opening notched the contour): the lines are
//     clipped to the new region — clipInnerLinesAfterCutChangeService;
//   - a cut was removed: the lines left hanging on its edge are extended —
//     extendInnerLinesAfterCutRemovalService.
// See the two utils for the rules. Call them inside the undo group of the
// write they follow.

// Pixels under which a point counts as ON a vertex / an edge.
const TOLERANCE_PX = 1;

// The annotation with the pixel positions of its refs (+ `extraIds`), or
// null when it holds no inner line to keep in step.
async function load(annotationId, extraIds = []) {
  if (!annotationId) return null;
  const annotation = await db.annotations.get(annotationId);
  if (!annotation || annotation.type !== "POLYGON" || annotation.isMesh3d)
    return null;
  if (!annotation.innerLines?.length) return null;
  const baseMap = await db.baseMaps.get(annotation.baseMapId);
  const imageSize = baseMap?.image?.imageSize;
  if (!imageSize?.width || !imageSize?.height) return null;

  const refIds = [
    ...(annotation.points || []),
    ...(annotation.innerPoints || []),
    ...(annotation.cuts || []).flatMap((cut) => cut?.points || []),
  ]
    .map((ref) => ref?.id)
    .concat(extraIds)
    .filter(Boolean);
  const rows = await db.points.bulkGet([...new Set(refIds)]);
  const positions = new Map();
  for (const row of rows) {
    if (!row) continue;
    positions.set(row.id, {
      x: row.x * imageSize.width,
      y: row.y * imageSize.height,
    });
  }
  return { annotation, imageSize, positions };
}

// Writes the result of a util: new point rows (pixels → normalized) and the
// row changes, then re-syncs the auto lines.
async function write({ annotation, imageSize }, result) {
  const pointRows = result.pointRows.map((p) => ({
    id: p.id,
    x: p.x / imageSize.width,
    y: p.y / imageSize.height,
    projectId: annotation.projectId,
    baseMapId: annotation.baseMapId,
    listingId: annotation.listingId,
  }));
  // A null flag field (legacy idx array migrated to ids) is removed.
  const updates = Object.fromEntries(
    Object.entries(result.updates).map(([key, value]) => [
      key,
      value === null ? undefined : value,
    ])
  );
  await withUndoGroup(async () => {
    await db.transaction("rw", db.points, db.annotations, async () => {
      if (pointRows.length) await db.points.bulkAdd(pointRows);
      await db.annotations.update(annotation.id, updates);
    });
    await syncAutoInnerLinesService({ annotationId: annotation.id });
  });
}

// Geometry of the inner lines, to take BEFORE a write which re-mints the
// contour ids (an opening notching the contour). Null: no inner line.
export async function snapshotInnerLinesService(annotationId) {
  const loaded = await load(annotationId);
  if (!loaded) return null;
  const before = snapshotInnerLines(loaded.annotation, loaded.positions);
  return before.length ? before : null;
}

// After a cut was added to `annotationId`. `before` is only needed when the
// write changed the contour ids (snapshotInnerLinesService); without it the
// current lines are clipped. Returns true when the row was written.
export async function clipInnerLinesAfterCutChangeService({
  annotationId,
  before,
}) {
  const loaded = await load(annotationId);
  if (!loaded) return false;
  const result = clipInnerLinesToRegion({
    annotation: loaded.annotation,
    positions: loaded.positions,
    before: before ?? snapshotInnerLines(loaded.annotation, loaded.positions),
    makeId: nanoid,
    tolerance: TOLERANCE_PX,
  });
  if (!result) return false;
  await write(loaded, result);
  return true;
}

// After a cut was removed from `annotationId`. `removedCutPointIds`: the
// point ids of its ring — their db.points rows must still exist (call this
// BEFORE deleting them). Returns true when the row was written.
export async function extendInnerLinesAfterCutRemovalService({
  annotationId,
  removedCutPointIds,
}) {
  const ids = (removedCutPointIds || []).filter(Boolean);
  if (ids.length < 3) return false;
  const loaded = await load(annotationId, ids);
  if (!loaded) return false;
  if (getValidInnerLines(loaded.annotation).length === 0) return false;
  const removedRing = ids.map((id) => loaded.positions.get(id)).filter(Boolean);
  const result = extendInnerLinesAfterCutRemoval({
    annotation: loaded.annotation,
    positions: loaded.positions,
    removedRing,
    makeId: nanoid,
    tolerance: TOLERANCE_PX,
  });
  if (!result) return false;
  await write(loaded, result);
  return true;
}
