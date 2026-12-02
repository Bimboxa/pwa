import db, { withSystemWrite } from "App/db/db";

import getBaseMapImageSizeFromRecord from "Features/baseMaps/utils/getBaseMapImageSizeFromRecord";

import buildOffsetZoneRings from "../utils/buildOffsetZoneRings";
import getAnnotationMembershipVertices, {
  getMembershipPointIds,
  resolveRefs,
} from "../utils/getAnnotationMembershipVertices";
import {
  canBelongToOffsetZone,
  isOffsetZone,
} from "../utils/offsetZonePredicates";
import resolveOffsetZoneId from "../utils/resolveOffsetZoneId";

// Recomputes `annotation.offsetZoneId` for every annotation of a base map
// (majority of the vertices inside the zone, see resolveOffsetZoneId) and
// writes the rows that changed in ONE bulk update.
//
// The membership is derived from the geometry: the write is a derived system
// write (no audit stamp, no dirty flag, no undo entry, no ownership / scope
// guard — a zone belongs to the base map and may hold rows of any user).

async function getImageSize(baseMapId) {
  try {
    const record = await db.baseMaps.get(baseMapId);
    const versions = await db.baseMapVersions
      .where("baseMapId")
      .equals(baseMapId)
      .toArray();
    const size = getBaseMapImageSizeFromRecord(record, versions);
    if (size?.width > 0 && size?.height > 0) return size;
  } catch (error) {
    console.warn("[offsetZones] image size lookup failed", error);
  }
  // Without a size the test runs in the normalized space (same result for
  // straight contours).
  return { width: 1, height: 1 };
}

/**
 * @param {{baseMapId: string}} args
 * @returns {Promise<{updatedCount: number, zoneCount: number}>}
 */
export default async function syncOffsetZoneMembershipService({ baseMapId }) {
  if (!baseMapId) return { updatedCount: 0, zoneCount: 0 };

  const rows = (
    await db.annotations.where("baseMapId").equals(baseMapId).toArray()
  ).filter((row) => !row.deletedAt);

  const zoneRows = rows.filter(isOffsetZone);
  const memberRows = rows.filter(canBelongToOffsetZone);

  // Nothing to compute and nothing stale to clear.
  if (zoneRows.length === 0 && !memberRows.some((row) => row.offsetZoneId)) {
    return { updatedCount: 0, zoneCount: 0 };
  }

  let zones = [];
  let pointsIndex = {};
  let size = { width: 1, height: 1 };

  if (zoneRows.length > 0) {
    const pointIds = new Set();
    [...zoneRows, ...memberRows].forEach((row) =>
      getMembershipPointIds(row).forEach((id) => pointIds.add(id))
    );
    const ids = [...pointIds];
    const pointRows = await db.points.bulkGet(ids);
    pointRows.forEach((point) => {
      if (point && !point.deletedAt) pointsIndex[point.id] = point;
    });
    size = await getImageSize(baseMapId);

    zones = zoneRows
      .map((row) =>
        buildOffsetZoneRings({
          id: row.id,
          points: resolveRefs(row.points, pointsIndex, size),
          cuts: (row.cuts ?? []).map((cut) => ({
            points: resolveRefs(cut?.points, pointsIndex, size),
          })),
        })
      )
      .filter(Boolean);
  }

  const updates = [];
  for (const row of memberRows) {
    const zoneId =
      zones.length > 0
        ? resolveOffsetZoneId(
            getAnnotationMembershipVertices(row, pointsIndex, size),
            zones
          )
        : null;
    if ((row.offsetZoneId ?? null) === zoneId) continue;
    updates.push({ key: row.id, changes: { offsetZoneId: zoneId } });
  }

  if (updates.length > 0) {
    await withSystemWrite(() =>
      db.transaction("rw", db.annotations, async (tx) => {
        tx.derivedWrite = true;
        await db.annotations.bulkUpdate(updates);
      })
    );
  }

  return { updatedCount: updates.length, zoneCount: zones.length };
}
