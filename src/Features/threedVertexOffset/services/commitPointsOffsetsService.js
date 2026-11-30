import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import syncAutoInnerLinesService from "Features/innerLines/services/syncAutoInnerLinesService";

const FIELDS = ["offsetTop", "offsetBottom"];

// Writes per-point offsets (`offsetTop` / `offsetBottom`, meters) for SEVERAL
// points of one annotation in a single update — one undo step:
//
//   offsetsByPointId: { [pointId]: { offsetTop?, offsetBottom? } }
//
// Every ref of each point is patched: the outer ring, the cut rings, the
// inner points (keyed `id`) and the guide lines (keyed `pointId`). The auto
// inner lines of a POLYGON are then re-synced (syncAutoInnerLinesService).
// db.points is never touched (offsets live on the annotation's refs, see
// docs/threed/POINTS_AND_TRANSFORMS.md). Returns true when something was
// written.
export default async function commitPointsOffsetsService({
  annotationId,
  offsetsByPointId,
}) {
  if (!annotationId || !offsetsByPointId) return false;
  const partials = new Map();
  for (const [pointId, offsets] of Object.entries(offsetsByPointId)) {
    const partial = {};
    for (const field of FIELDS) {
      if (Number.isFinite(offsets?.[field])) partial[field] = offsets[field];
    }
    if (Object.keys(partial).length) partials.set(pointId, partial);
  }
  if (partials.size === 0) return false;

  const annotation = await db.annotations.get(annotationId);
  if (!annotation) return false;

  let touched = false;
  const patch = (ref, id) => {
    const partial = partials.get(id);
    if (!partial) return ref;
    touched = true;
    return { ...ref, ...partial };
  };
  const remap = (refs) => (refs || []).map((ref) => patch(ref, ref?.id));

  const updates = { points: remap(annotation.points) };
  if (annotation.cuts) {
    updates.cuts = annotation.cuts.map((cut) => ({
      ...cut,
      points: remap(cut.points),
    }));
  }
  if (annotation.innerPoints) {
    updates.innerPoints = remap(annotation.innerPoints);
  }
  if (Array.isArray(annotation.guideLines)) {
    updates.guideLines = annotation.guideLines.map((line) => ({
      ...line,
      points: (line?.points || []).map((g) => patch(g, g?.pointId)),
    }));
  }
  if (!touched) return false;
  // The heights changed: the folds of the 3D faces may have too (auto inner
  // lines added / removed) — same undo step.
  await withUndoGroup(async () => {
    await db.annotations.update(annotationId, updates);
    await syncAutoInnerLinesService({ annotationId });
  });
  return true;
}
