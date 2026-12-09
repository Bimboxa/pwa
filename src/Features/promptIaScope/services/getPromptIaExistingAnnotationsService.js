import db from "App/db/db";

import { SCOPE_ANNOTATION_TYPES } from "../utils/buildPromptIaScopeContext";

// Beyond, the context would not fit a chat: the listing is cut and says so.
export const MAX_EXISTING_ANNOTATIONS = 5000;

const round5 = (value) => Math.round(value * 1e5) / 1e5;
const round3 = (value) => Math.round(value * 1e3) / 1e3;

/**
 * Annotations already drawn in the listings of a Krto, as an external model
 * reads them (Prompt IA of an existing Krto): what it must NOT redraw, and
 * what it continues. Points NORMALIZED in [0, 1] on the image of their base
 * map (the frame they are stored in — never the PDF user space).
 *
 * Only the annotations of the templates sent with the listing, on the base
 * maps sent in the zip.
 *
 * @param {Object} params
 * @param {Array<{id: string, templates: Array<{id: string}>}>} params.listings
 * @param {string[]} params.baseMapIds
 * @param {number} [params.max]
 * @returns {Promise<{annotationsByListingId: Object<string, Object[]>,
 *   totalByListingId: Object<string, number>, truncated: boolean}>}
 */
export default async function getPromptIaExistingAnnotationsService({
  listings,
  baseMapIds,
  max = MAX_EXISTING_ANNOTATIONS,
}) {
  const annotationsByListingId = {};
  const totalByListingId = {};
  const listingIds = (listings ?? []).map((l) => l.id).filter(Boolean);
  if (listingIds.length === 0)
    return { annotationsByListingId, totalByListingId, truncated: false };

  const baseMapIdSet = new Set(baseMapIds ?? []);
  const templateIdsByListingId = new Map(
    listings.map((l) => [l.id, new Set((l.templates ?? []).map((t) => t.id))])
  );
  const rows = (
    await db.annotations.where("listingId").anyOf(listingIds).toArray()
  ).filter(
    (row) =>
      !row.deletedAt &&
      !row.isOffsetZone &&
      !row.isBaseMapAnnotation &&
      SCOPE_ANNOTATION_TYPES.includes(row.type) &&
      baseMapIdSet.has(row.baseMapId) &&
      templateIdsByListingId.get(row.listingId)?.has(row.annotationTemplateId)
  );
  rows.forEach((row) => {
    totalByListingId[row.listingId] =
      (totalByListingId[row.listingId] ?? 0) + 1;
  });
  const kept = rows.slice(0, max);

  const pointIds = [
    ...new Set(kept.flatMap((row) => (row.points ?? []).map((p) => p.id))),
  ];
  const pointById = new Map();
  (await db.points.bulkGet(pointIds)).forEach((point) => {
    if (point && !point.deletedAt) pointById.set(point.id, point);
  });

  kept.forEach((row) => {
    const points = (row.points ?? [])
      .map((ref) => pointById.get(ref.id))
      .filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
      .map((p) => ({ x: round5(p.x), y: round5(p.y) }));
    if (points.length === 0) return;
    (annotationsByListingId[row.listingId] ??= []).push({
      // real id: the answer points at it to correct the annotation
      id: row.id,
      annotationTemplateId: row.annotationTemplateId,
      baseMapId: row.baseMapId,
      type: row.type,
      ...(row.label ? { label: row.label } : {}),
      ...(row.closeLine ? { closeLine: true } : {}),
      // metres — set on the annotation only when it departs from its template
      ...(Number.isFinite(row.height) ? { height: round3(row.height) } : {}),
      ...(Number.isFinite(row.offsetZ) ? { offsetZ: round3(row.offsetZ) } : {}),
      points,
    });
  });

  return {
    annotationsByListingId,
    totalByListingId,
    truncated: rows.length > kept.length,
  };
}
