import db from "App/db/db";

import getBaseMapImageSizeFromRecord from "Features/baseMaps/utils/getBaseMapImageSizeFromRecord";

import buildOffsetZoneRings from "../utils/buildOffsetZoneRings";
import {
  getMembershipPointIds,
  resolveRefs,
} from "../utils/getAnnotationMembershipVertices";
import { getZoneOffset, isOffsetZone } from "../utils/offsetZonePredicates";

// Offset zones of a base map as an external model reads them (Prompt IA
// context): same shape as the one it may give back (parseOffsetZonesInput) —
// rings NORMALIZED in [0, 1] on the image (arcs expanded), shift in metres
// along the normal of the base map.

const round5 = (value) => Math.round(value * 1e5) / 1e5;

/**
 * @param {{baseMapId: string}} args
 * @returns {Promise<Array<{label: string|null, offset: number,
 *   polygon: number[][], holes?: number[][][]}>>}
 */
export default async function getOffsetZonesForPromptService({ baseMapId }) {
  if (!baseMapId) return [];
  const zoneRows = (
    await db.annotations.where("baseMapId").equals(baseMapId).toArray()
  ).filter((row) => !row.deletedAt && isOffsetZone(row));
  if (!zoneRows.length) return [];

  const ids = [...new Set(zoneRows.flatMap(getMembershipPointIds))];
  const pointsIndex = {};
  (await db.points.bulkGet(ids)).forEach((point) => {
    if (point && !point.deletedAt) pointsIndex[point.id] = point;
  });

  // Arcs are expanded in pixel space (isotropic), then normalized back.
  let size = { width: 1, height: 1 };
  try {
    const record = await db.baseMaps.get(baseMapId);
    const versions = await db.baseMapVersions
      .where("baseMapId")
      .equals(baseMapId)
      .toArray();
    const found = getBaseMapImageSizeFromRecord(record, versions);
    if (found?.width > 0 && found?.height > 0) size = found;
  } catch (error) {
    console.warn("[offsetZones] image size lookup failed", error);
  }
  const toPairs = (ring) =>
    ring.map((p) => [round5(p.x / size.width), round5(p.y / size.height)]);

  return zoneRows
    .map((row) => {
      const rings = buildOffsetZoneRings({
        id: row.id,
        points: resolveRefs(row.points, pointsIndex, size),
        cuts: (row.cuts ?? []).map((cut) => ({
          points: resolveRefs(cut?.points, pointsIndex, size),
        })),
      });
      if (!rings) return null;
      return {
        label: row.label ?? null,
        offset: getZoneOffset(row),
        polygon: toPairs(rings.outer),
        ...(rings.holes.length ? { holes: rings.holes.map(toPairs) } : {}),
      };
    })
    .filter(Boolean)
    .sort((a, b) => String(a.label).localeCompare(String(b.label)));
}
