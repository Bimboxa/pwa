import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import softDeleteOrphanPoints from "Features/annotations/services/softDeleteOrphanPoints";

import {
  INNER_ZONE_SIDE_BOTTOM,
  INNER_ZONE_SIDE_TOP,
  getInnerZoneBaseKey,
} from "../utils/computeInnerLineZones";

// "Stepped" height of ONE inner zone of a POLYGON (see computeInnerLineZones):
// the zone moves as a block by `delta` (meters), its neighbours stay where
// they are and risers close the step.
//
// zone: an entry of the resolved annotation.innerLineZones (pixels) ;
// patch: { delta?, side? } ; imageSize: { width, height }.
//
// The values live on a seed entry of `annotation.innerLineFaces`
// ([{ id, points: [{ pointId }], delta, side }], same shape as
// heightCutFaces): ONE point inside the zone (db.points), which follows the
// annotation like any of its points. A delta back to 0 removes the entry.
//
// Returns the key of the zone after the update (a seed entry renames it: the
// caller re-selects it), undefined when nothing was written. One undo step.
export default async function updateInnerZoneFaceService({
  annotationId,
  zone,
  patch,
  imageSize,
}) {
  const raw = await db.annotations.get(annotationId);
  if (!raw || !zone) return;

  const values = {};
  if (patch?.delta !== undefined) {
    const delta = Number(patch.delta);
    values.delta = Number.isFinite(delta) ? delta : 0;
  }
  if (patch?.side !== undefined) {
    values.side =
      patch.side === INNER_ZONE_SIDE_BOTTOM
        ? INNER_ZONE_SIDE_BOTTOM
        : INNER_ZONE_SIDE_TOP;
  }
  if (!Object.keys(values).length) return;

  const entries = raw.innerLineFaces ?? [];

  // 1. Existing seed entry.
  const current = zone.faceEntryId
    ? entries.find((entry) => entry.id === zone.faceEntryId)
    : null;
  if (current) {
    const next = { ...current, ...values };
    if (!next.delta) {
      await removeEntry({ raw, entry: current });
      return getInnerZoneBaseKey(zone.cornerIds);
    }
    await db.annotations.update(annotationId, {
      innerLineFaces: entries.map((entry) =>
        entry.id === current.id ? next : entry
      ),
    });
    return zone.key;
  }

  // 2. New seed entry (nothing to store for a zone left at its level).
  const entry = {
    id: nanoid(),
    delta: 0,
    side: INNER_ZONE_SIDE_TOP,
    ...values,
  };
  if (!entry.delta) return;
  const { width, height } = imageSize ?? {};
  const seed = zone.labelPoint;
  if (!width || !height || !seed) return;
  const pointRow = {
    id: nanoid(),
    x: seed.x / width,
    y: seed.y / height,
    projectId: raw.projectId,
    baseMapId: raw.baseMapId,
    listingId: raw.listingId,
  };
  entry.points = [{ pointId: pointRow.id }];
  await withUndoGroup(async () => {
    await db.transaction("rw", db.points, db.annotations, async () => {
      await db.points.add(pointRow);
      await db.annotations.update(annotationId, {
        innerLineFaces: [...entries, entry],
      });
    });
  });
  return `F:${entry.id}`;
}

// Removes the seed entry of a zone: the zone goes back to its own level.
// The seed point is dropped with it (best effort).
export async function removeInnerZoneFaceService({
  annotationId,
  faceEntryId,
}) {
  const raw = await db.annotations.get(annotationId);
  const entry = (raw?.innerLineFaces ?? []).find((e) => e.id === faceEntryId);
  if (!entry) return false;
  await removeEntry({ raw, entry });
  return true;
}

async function removeEntry({ raw, entry }) {
  await withUndoGroup(async () => {
    await db.annotations.update(raw.id, {
      innerLineFaces: raw.innerLineFaces.filter((e) => e.id !== entry.id),
    });
    try {
      await softDeleteOrphanPoints({
        baseMapIds: [raw.baseMapId],
        candidatePointIds: new Set((entry.points ?? []).map((p) => p.pointId)),
      });
    } catch (error) {
      console.warn("[innerLines] orphan seed cleanup failed", error);
    }
  });
}
