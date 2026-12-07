import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import deleteInnerLinesService from "./deleteInnerLinesService";
import { clipInnerLinesAfterCutChangeService } from "./syncInnerLinesWithCutsService";
import { removeInnerZoneFaceService } from "./updateInnerZoneFaceService";

// True when an inner zone can be turned into an opening: a closed loop of
// inner lines standing clear of the contour and of the openings — every
// corner of its ring is an inner point, and it holds no hole.
//
// zone: an entry of the resolved annotation.innerLineZones ;
// annotation: the resolved (or raw) POLYGON.
export function canConvertInnerZoneToCut({ annotation, zone }) {
  if (!annotation || annotation.type !== "POLYGON" || annotation.isMesh3d)
    return false;
  const cornerIds = zone?.cornerIds ?? [];
  if (cornerIds.length < 3) return false;
  if (zone.holes?.length || zone.arcPointIds?.length) return false;
  // A vertex of an opening on the ring has no id of its own: the ring then
  // counts more vertices than corners.
  if ((zone.points?.length ?? 0) !== cornerIds.length) return false;
  const innerIds = new Set(
    (annotation.innerPoints || []).map((ref) => ref?.id)
  );
  return cornerIds.every((id) => innerIds.has(id));
}

// Turns ONE inner zone of a POLYGON into an opening (`annotation.cuts`): the
// loop of inner lines around it becomes the ring of the cut.
//
// - the ring of the cut gets point rows of its own (a vertex of a cut is
//   never the end of an inner line: the lines still ending on the loop keep
//   their inner points, now lying on the edge of the opening);
// - the lines of the loop, and the lines / inner points inside the zone, are
//   removed; the block delta of the zone (innerLineFaces) too;
// - the remaining lines are clipped to the new region.
//
// Returns the id of the new cut, undefined when nothing was written. One undo
// step.
export default async function convertInnerZoneToCutService({
  annotationId,
  zone,
}) {
  const raw = await db.annotations.get(annotationId);
  if (!canConvertInnerZoneToCut({ annotation: raw, zone })) return;

  const cornerIds = zone.cornerIds;
  const rows = await db.points.bulkGet(cornerIds);
  if (rows.some((row) => !row)) return;

  const cutId = nanoid();
  const pointRows = rows.map((row) => ({
    id: nanoid(),
    x: row.x,
    y: row.y,
    projectId: raw.projectId,
    baseMapId: raw.baseMapId,
    listingId: raw.listingId,
  }));
  const cut = { id: cutId, points: pointRows.map(({ id }) => ({ id })) };

  // Lines of the loop (two consecutive corners) and lines reaching a point
  // inside the zone.
  const n = cornerIds.length;
  const indexOf = new Map(cornerIds.map((id, i) => [id, i]));
  const interior = new Set(zone.interiorIds ?? []);
  const lineIds = (raw.innerLines || [])
    .filter((line) => {
      const [a, b] = (line?.points || []).map((p) => p?.pointId);
      if (interior.has(a) || interior.has(b)) return true;
      const i = indexOf.get(a);
      const j = indexOf.get(b);
      if (i === undefined || j === undefined) return false;
      const gap = Math.abs(i - j);
      return gap === 1 || gap === n - 1;
    })
    .map((line) => line.id);

  const updates = { cuts: [...(raw.cuts ?? []), cut] };
  if (interior.size && Array.isArray(raw.innerPoints)) {
    updates.innerPoints = raw.innerPoints.filter(
      (ref) => !interior.has(ref?.id)
    );
  }

  await withUndoGroup(async () => {
    if (zone.faceEntryId) {
      await removeInnerZoneFaceService({
        annotationId,
        faceEntryId: zone.faceEntryId,
      });
    }
    await db.transaction("rw", db.points, db.annotations, async () => {
      await db.points.bulkAdd(pointRows);
      await db.annotations.update(annotationId, updates);
    });
    await deleteInnerLinesService({ annotationId, lineIds });
    await clipInnerLinesAfterCutChangeService({ annotationId });
  });
  return cutId;
}
