import db from "App/db/db";

import commitPointsOffsetsService from "Features/threedVertexOffset/services/commitPointsOffsetsService";
import { withUndoGroup } from "App/db/undoManager";

// isoHeight of an inner line (« Courbe de niveau »): both ends sit at the
// same height.
//   - `isoHeight` (boolean): sets / clears the flag; setting it levels the
//     second end on the first.
//   - `height` (meters, offsetTop semantics): written on both ends.
// One undo step.
export default async function setInnerLineIsoHeightService({
  annotationId,
  lineId,
  isoHeight,
  height,
}) {
  if (!annotationId || !lineId) return false;
  const annotation = await db.annotations.get(annotationId);
  const lines = annotation?.innerLines;
  const line = (lines || []).find((l) => l?.id === lineId);
  if (!line) return false;
  const [idA, idB] = (line.points || []).map((p) => p?.pointId);
  if (!idA || !idB) return false;

  const nextIso =
    isoHeight == null ? Boolean(line.isoHeight) : Boolean(isoHeight);
  let level = Number.isFinite(height) ? height : null;
  if (level == null && nextIso && !line.isoHeight) {
    const refA = [
      ...(annotation.points || []),
      ...(annotation.innerPoints || []),
    ].find((ref) => ref?.id === idA);
    level = Number(refA?.offsetTop) || 0;
  }

  await withUndoGroup(async () => {
    if (nextIso !== Boolean(line.isoHeight)) {
      await db.annotations.update(annotationId, {
        innerLines: lines.map((l) => {
          if (l?.id !== lineId) return l;
          const next = { ...l };
          if (nextIso) {
            next.isoHeight = true;
            // Flagged by the user: the line is theirs from now on.
            delete next.isAuto;
          } else delete next.isoHeight;
          return next;
        }),
      });
    }
    if (level != null) {
      await commitPointsOffsetsService({
        annotationId,
        offsetsByPointId: {
          [idA]: { offsetTop: level },
          [idB]: { offsetTop: level },
        },
      });
    }
  });
  return true;
}
