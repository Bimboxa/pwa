import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import syncAutoInnerLinesService from "./syncAutoInnerLinesService";

// Removes inner lines from a POLYGON. An interior vertex left without any
// line is removed with them — unless it carries a height (it then stays as a
// plain inner point, so the surface keeps its shape). The db.points rows of
// the removed vertices are left to the orphan purge.
export default async function deleteInnerLinesService({
  annotationId,
  lineIds,
}) {
  const ids = new Set(lineIds || []);
  if (!annotationId || ids.size === 0) return false;
  const annotation = await db.annotations.get(annotationId);
  const lines = annotation?.innerLines;
  if (!Array.isArray(lines)) return false;

  const removed = lines.filter((line) => ids.has(line?.id));
  if (removed.length === 0) return false;
  const remaining = lines.filter((line) => !ids.has(line?.id));

  const endsOf = (list) =>
    new Set(list.flatMap((l) => (l?.points || []).map((p) => p?.pointId)));
  const freed = endsOf(removed);
  const stillUsed = endsOf(remaining);
  const updates = { innerLines: remaining };
  if (Array.isArray(annotation.innerPoints)) {
    const innerPoints = annotation.innerPoints.filter(
      (ref) =>
        !freed.has(ref?.id) ||
        stillUsed.has(ref?.id) ||
        Number(ref?.offsetTop) ||
        Number(ref?.offsetBottom)
    );
    if (innerPoints.length !== annotation.innerPoints.length) {
      updates.innerPoints = innerPoints;
    }
  }
  // The faces changed: auto lines are re-synced (a deleted AUTO line that is
  // still a fold of the 3D surface comes back — it is geometry, not a choice).
  await withUndoGroup(async () => {
    await db.annotations.update(annotationId, updates);
    await syncAutoInnerLinesService({ annotationId });
  });
  return true;
}
