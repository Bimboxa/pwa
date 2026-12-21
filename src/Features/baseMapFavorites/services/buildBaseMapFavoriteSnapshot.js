import db from "App/db/db";

import collectReferencedPointIds from "Features/annotations/utils/collectReferencedPointIds";
import { canDuplicateBaseMap } from "Features/baseMaps/services/duplicateBaseMapService";
import { getLiveMeshPaintsByHostIds } from "Features/meshPaint/services/copyMeshPaintsService";

export const BASE_MAP_FAVORITE_SNAPSHOT_VERSION = 1;

const notDeleted = (r) => r && !r.deletedAt;

// Annotations that only make sense next to rows a favorite does not carry
// (blocks library, the other base maps of the project).
const EXCLUDED_TYPES = new Set(["BLOCK_INSTANCE", "BASE_MAP_LINK"]);

const isBaseMapOwned = (a) =>
  Boolean(a.isBaseMapAnnotation || a.isOffsetZone || a.isScaleSegment);

const isAnnotationListing = (listing) =>
  listing?.entityModel?.type === "LOCATED_ENTITY";

// Same eligibility as the base map duplication (plain image + versions).
export function canFavoriteBaseMap(baseMap) {
  return canDuplicateBaseMap(baseMap);
}

/**
 * Reads everything a favorite keeps of a base map: the SOURCE rows, as they
 * are in the project database (ids untouched — they are remapped when a base
 * map is created from the favorite, createBaseMapFromFavoriteService).
 *
 * - base map record, its versions and their image files;
 * - the annotations drawn on it that are DISPLAYED: `visibleAnnotationIds`
 *   is the editor's own list (hidden listings / templates / layers already
 *   left out), `hiddenAnnotationIds` the « Masquer l'annotation » registry.
 *   Base-map-owned annotations (scale segment, offset zones) follow unless
 *   hidden by that command;
 * - their points, per-base-map layers, relations and painted mesh parts;
 * - the annotation listings they belong to, with ALL their templates (the
 *   listing comes back as a complete library).
 *
 * Left out: business objects, comments, blocks, section marks, entities.
 * A templateless annotation bound to a business-objects listing is kept as
 * a scope-level one.
 *
 * @returns {Promise<Object|null>} null when the base map cannot be a favorite
 */
export default async function buildBaseMapFavoriteSnapshot({
  baseMapId,
  scopeId = null,
  visibleAnnotationIds = null,
  hiddenAnnotationIds = null,
}) {
  const baseMap = await db.baseMaps.get(baseMapId);
  if (!notDeleted(baseMap) || !canFavoriteBaseMap(baseMap)) return null;

  // versions + files

  const versions = (
    await db.baseMapVersions.where("baseMapId").equals(baseMapId).toArray()
  ).filter(notDeleted);

  const fileNames = [
    ...new Set(
      [
        baseMap.image?.fileName,
        ...versions.map((v) => v.image?.fileName),
      ].filter(Boolean)
    ),
  ];
  const files = (await db.files.bulkGet(fileNames)).filter(Boolean);

  // annotations

  const visibleSet = visibleAnnotationIds
    ? new Set(visibleAnnotationIds)
    : null;
  const hiddenSet = new Set(hiddenAnnotationIds ?? []);

  const candidates = (
    await db.annotations.where("baseMapId").equals(baseMapId).toArray()
  ).filter(
    (a) =>
      notDeleted(a) &&
      !EXCLUDED_TYPES.has(a.type) &&
      !hiddenSet.has(a.id) &&
      (isBaseMapOwned(a) || !visibleSet || visibleSet.has(a.id))
  );

  // listings: the annotation listings of the kept annotations (and of the
  // templates they use)

  const usedTemplateIds = [
    ...new Set(candidates.map((a) => a.annotationTemplateId).filter(Boolean)),
  ];
  const usedTemplates = (
    await db.annotationTemplates.bulkGet(usedTemplateIds)
  ).filter(notDeleted);

  const listingIds = [
    ...new Set(
      [
        ...candidates.map((a) => a.listingId),
        ...usedTemplates.map((t) => t.listingId),
      ].filter(Boolean)
    ),
  ];
  const listings = (await db.listings.bulkGet(listingIds)).filter(
    (l) => notDeleted(l) && isAnnotationListing(l)
  );
  const keptListingIds = new Set(listings.map((l) => l.id));

  const annotations = candidates.filter(
    (a) =>
      !a.listingId ||
      keptListingIds.has(a.listingId) ||
      isBaseMapOwned(a) ||
      a.isTemplateless
  );
  const annotationIds = annotations.map((a) => a.id);

  // templates: the whole library of each kept listing. BLOCK templates need
  // their block row, which does not follow.

  const annotationTemplates =
    keptListingIds.size > 0
      ? (
          await db.annotationTemplates
            .where("listingId")
            .anyOf([...keptListingIds])
            .toArray()
        ).filter((t) => notDeleted(t) && !t.blockId)
      : [];

  // points, layers, rels, painted parts

  const pointIds = collectReferencedPointIds(annotations);
  const byIds = (table, index) =>
    annotationIds.length > 0
      ? table
          .where(index)
          .anyOf(annotationIds)
          .toArray()
          .then((rows) => rows.filter(notDeleted))
      : [];

  const [
    points,
    layers,
    meshRels,
    subtractionRels,
    openingRels,
    mappingRels,
    meshPaints,
  ] = await Promise.all([
    pointIds.size > 0
      ? db.points.bulkGet([...pointIds]).then((rows) => rows.filter(notDeleted))
      : [],
    db.layers
      .where("baseMapId")
      .equals(baseMapId)
      .toArray()
      .then((rows) =>
        rows.filter(
          (l) => notDeleted(l) && (!l.scopeId || l.scopeId === scopeId)
        )
      ),
    byIds(db.relAnnotationMeshCells, "parentAnnotationId"),
    byIds(db.relAnnotationSubtractions, "sourceAnnotationId"),
    byIds(db.relAnnotationOpenings, "hostAnnotationId"),
    byIds(db.relAnnotationMappingCategory, "annotationId"),
    getLiveMeshPaintsByHostIds(annotationIds),
  ]);

  const activeVersion = versions.find((v) => v.isActive) ?? versions[0];

  return {
    snapshotVersion: BASE_MAP_FAVORITE_SNAPSHOT_VERSION,
    thumbnail:
      activeVersion?.image?.thumbnail ?? baseMap.image?.thumbnail ?? null,
    baseMap,
    versions,
    files,
    listings,
    annotationTemplates,
    annotations,
    points,
    layers,
    meshRels,
    subtractionRels,
    openingRels,
    mappingRels,
    meshPaints,
  };
}
