import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import commitPointsOffsetsService from "Features/threedVertexOffset/services/commitPointsOffsetsService";

// "Continuous" height of an inner zone (see computeInnerLineZones): `height`
// (meters) is written on EVERY point of the zone — its corners, the control
// points of its arcs and the inner points it holds — so the zone becomes
// level and the neighbouring zones sharing those points slope towards it.
//
//   pointIds: ids of refs of `annotation.points` / `annotation.innerPoints`
//   field: "offsetTop" (default) | "offsetBottom"
//
// A level line (`isoHeight`) with ONE end in the zone is no longer level: its
// flag is cleared. The vertices of the openings are not touched. One undo
// step, one write of the offsets (commitPointsOffsetsService).
export default async function setInnerZoneHeightService({
  annotationId,
  pointIds,
  height,
  field = "offsetTop",
}) {
  if (!annotationId || !Number.isFinite(height)) return false;
  const ids = new Set((pointIds || []).filter(Boolean));
  if (ids.size === 0) return false;

  const annotation = await db.annotations.get(annotationId);
  if (!annotation) return false;

  const lines = annotation.innerLines || [];
  const nextLines = lines.map((line) => {
    if (!line?.isoHeight) return line;
    const [a, b] = (line.points || []).map((p) => p?.pointId);
    if (ids.has(a) === ids.has(b)) return line;
    const next = { ...line };
    delete next.isoHeight;
    return next;
  });
  const linesChanged = nextLines.some((line, i) => line !== lines[i]);

  const offsetsByPointId = {};
  for (const id of ids) offsetsByPointId[id] = { [field]: height };

  let written = false;
  await withUndoGroup(async () => {
    if (linesChanged) {
      await db.annotations.update(annotationId, { innerLines: nextLines });
    }
    written = await commitPointsOffsetsService({
      annotationId,
      offsetsByPointId,
    });
  });
  return written || linesChanged;
}
