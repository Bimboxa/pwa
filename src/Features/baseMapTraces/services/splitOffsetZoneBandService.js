import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { bumpSnapIndexEpoch } from "Features/threedEditor/threedEditorSlice";

import getNextOffsetZoneLabel from "Features/offsetZones/utils/getNextOffsetZoneLabel";
import { isOffsetZone } from "Features/offsetZones/utils/offsetZonePredicates";

import { getBandExtent } from "../utils/buildTraceSegments";

const SAME = 1e-4;

/**
 * Splits an offset band at the normalized abscissa `x`: the zone keeps its
 * left part, a new zone with the same shift takes the right part. One undo
 * step.
 *
 * @returns {Promise<string|null>} id of the new zone
 */
export default async function splitOffsetZoneBandService({
  zoneId,
  x,
  dispatch,
}) {
  const zone = await db.annotations.get(zoneId);
  if (!zone || !isOffsetZone(zone)) return null;
  const pointIds = (zone.points ?? []).map((p) => p.id);
  const rows = (await db.points.bulkGet(pointIds)).filter(Boolean);
  const extent = getBandExtent(rows);
  if (!extent || !(x - extent.x0 > SAME) || !(extent.x1 - x > SAME)) {
    return null;
  }

  const labels = (
    await db.annotations.where("baseMapId").equals(zone.baseMapId).toArray()
  )
    .filter((row) => !row.deletedAt && isOffsetZone(row))
    .map((row) => row.label);

  // The new zone: same rows, fresh ids, left edge on `x`.
  const newPoints = rows.map((row) => ({
    id: nanoid(),
    x: Math.abs(row.x - extent.x0) < SAME ? x : row.x,
    y: row.y,
    baseMapId: row.baseMapId,
    projectId: row.projectId,
    listingId: null,
  }));
  const idByOldId = new Map(rows.map((row, i) => [row.id, newPoints[i].id]));
  const newZone = {
    ...zone,
    id: nanoid(),
    label: getNextOffsetZoneLabel(labels),
    points: zone.points
      .filter((p) => idByOldId.has(p.id))
      .map((p) => ({ ...p, id: idByOldId.get(p.id) })),
  };
  delete newZone.cuts;
  delete newZone.createdAt;
  delete newZone.updatedAt;

  const shrink = rows
    .filter((row) => Math.abs(row.x - extent.x1) < SAME)
    .map((row) => ({ key: row.id, changes: { x } }));

  await withUndoGroup(() =>
    db.transaction("rw", db.points, db.annotations, async () => {
      await db.points.bulkUpdate(shrink);
      await db.points.bulkAdd(newPoints);
      await db.annotations.add(newZone);
    })
  );
  dispatch?.(triggerAnnotationsUpdate());
  dispatch?.(bumpSnapIndexEpoch());
  return newZone.id;
}
