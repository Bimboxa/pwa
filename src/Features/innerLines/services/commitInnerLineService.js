import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import buildInnerLineCommit from "../utils/buildInnerLineCommit";
import syncAutoInnerLinesService from "./syncAutoInnerLinesService";

// Commits a drawn polyline as inner lines of a POLYGON (« Ligne intérieure »
// command — see buildInnerLineCommit for the rules). `drawnPoints` are in
// image pixels (resolved space), `tolerance` too. One undo step.
// Returns the ids of the created lines ([] when nothing was written).
export default async function commitInnerLineService({
  annotationId,
  drawnPoints,
  tolerance,
}) {
  if (!annotationId || !Array.isArray(drawnPoints) || drawnPoints.length < 2)
    return [];
  const annotation = await db.annotations.get(annotationId);
  if (!annotation || annotation.type !== "POLYGON" || annotation.isMesh3d)
    return [];
  const baseMap = await db.baseMaps.get(annotation.baseMapId);
  const imageSize = baseMap?.image?.imageSize;
  if (!imageSize?.width || !imageSize?.height) return [];

  const refIds = [
    ...(annotation.points || []),
    ...(annotation.innerPoints || []),
    ...(annotation.cuts || []).flatMap((cut) => cut?.points || []),
  ]
    .map((ref) => ref?.id)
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

  const commit = buildInnerLineCommit({
    annotation,
    positions,
    drawnPoints,
    makeId: nanoid,
    ...(tolerance > 0 ? { tolerance } : {}),
  });
  if (!commit) return [];

  const pointRows = commit.pointRows.map((p) => ({
    id: p.id,
    x: p.x / imageSize.width,
    y: p.y / imageSize.height,
    projectId: annotation.projectId,
    baseMapId: annotation.baseMapId,
    listingId: annotation.listingId,
  }));
  // A null flag field (legacy idx array migrated to ids) is removed.
  const updates = Object.fromEntries(
    Object.entries(commit.updates).map(([key, value]) => [
      key,
      value === null ? undefined : value,
    ])
  );

  await withUndoGroup(() =>
    db
      .transaction("rw", db.points, db.annotations, async () => {
        if (pointRows.length) await db.points.bulkAdd(pointRows);
        await db.annotations.update(annotationId, updates);
      })
      .then(() => syncAutoInnerLinesService({ annotationId }))
  );
  return commit.lineIds;
}
