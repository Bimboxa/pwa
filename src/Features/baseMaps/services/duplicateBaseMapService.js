import { nanoid } from "@reduxjs/toolkit";
import { generateKeyBetween } from "fractional-indexing";

import db from "App/db/db";
import { withoutUndo } from "App/db/undoManager";

import collectReferencedPointIds from "Features/annotations/utils/collectReferencedPointIds";
import {
  remapPointIds,
  remapAnnotationIds,
} from "Features/annotations/utils/remapAnnotationRefs";
import { remapRulerLabelOffsets } from "Features/annotations/utils/getRulerSegmentKey";
import { remapComponentAnnotationRefs } from "Features/annotationComponents/utils/remapComponentRefs";
import {
  buildMeshPaintCopiesForDuplicate,
  getLiveMeshPaintsByHostIds,
} from "Features/meshPaint/services/copyMeshPaintsService";
import { fromUserCoords } from "Features/threedEditor/utils/userCoords";

const notDeleted = (r) => r && !r.deletedAt;

// Base maps whose content is not a plain image + versions (detail pages,
// blocks library, photos, scans, 3D scenes): not duplicable.
export function canDuplicateBaseMap(baseMap) {
  if (!baseMap) return false;
  return !(
    baseMap.isDetail ||
    baseMap.isBlocksBaseMap ||
    baseMap.isPhoto ||
    baseMap.isOrthophoto ||
    baseMap.isReconstruction3d ||
    baseMap.scene3d ||
    baseMap.localScan
  );
}

// The copy is born as a fresh record of the current user: the "creating"
// audit hook re-stamps the fields removed here.
export function prepareCopy(record) {
  const copy = { ...record };
  delete copy.createdAt;
  delete copy.updatedAt;
  delete copy.createdBy;
  delete copy.createdByUserIdMaster;
  delete copy.updatedByUserIdMaster;
  delete copy.deletedAt;
  delete copy.deletedByUserIdMaster;
  return copy;
}

export function buildIdMap(records) {
  const map = {};
  records.forEach((r) => (map[r.id] = nanoid()));
  return map;
}

// Same order as useBaseMaps: fractional sortIndex, then name.
function compareBaseMapRecords(a, b) {
  if (a.sortIndex != null && b.sortIndex != null) {
    return a.sortIndex < b.sortIndex ? -1 : a.sortIndex > b.sortIndex ? 1 : 0;
  }
  if (a.sortIndex != null) return -1;
  if (b.sortIndex != null) return 1;
  return (a.name || "").localeCompare(b.name || "");
}

// sortIndex landing the copy right after its source. When the listing has a
// missing key or a tie, the whole listing is re-ranked (`updates`).
async function getSortIndexAfter(source) {
  const siblings = (
    await db.baseMaps.where("listingId").equals(source.listingId).toArray()
  )
    .filter(notDeleted)
    .sort(compareBaseMapRecords);

  let keys = siblings.map((r) => r.sortIndex ?? null);
  const isValid = keys.every(
    (key, i) => key != null && (i === 0 || keys[i - 1] < key)
  );
  const updates = [];
  if (!isValid) {
    let prev = null;
    keys = siblings.map((r) => {
      prev = generateKeyBetween(prev, null);
      if (r.sortIndex !== prev)
        updates.push({ key: r.id, changes: { sortIndex: prev } });
      return prev;
    });
  }

  const index = siblings.findIndex((r) => r.id === source.id);
  const sortIndex =
    index === -1
      ? generateKeyBetween(keys[keys.length - 1] ?? null, null)
      : generateKeyBetween(keys[index], keys[index + 1] ?? null);

  return { sortIndex, updates };
}

// Annotations of the base map that follow the copy: the ones owned by the
// base map itself, and the ones of the given scope (own listings only — a
// listing linked from another scope is read-only there).
async function getAnnotationsToCopy(baseMapId, scopeId) {
  const rows = (
    await db.annotations.where("baseMapId").equals(baseMapId).toArray()
  ).filter(notDeleted);

  const scopeListingIds = new Set();
  if (scopeId) {
    (await db.listings.where("scopeId").equals(scopeId).toArray())
      .filter(notDeleted)
      .forEach((l) => scopeListingIds.add(l.id));
  }

  return rows.filter((a) => {
    if (a.isBaseMapAnnotation || a.isOffsetZone || a.isScaleSegment)
      return true;
    if (!scopeId) return false;
    if (!a.listingId) return a.scopeId === scopeId;
    return scopeListingIds.has(a.listingId);
  });
}

const remapId = (map, id) => (id && map[id]) || id;

// `templateIdMap`: only when the templates are copied along (base map
// favorites, Features/baseMapFavorites) — it covers the component refs; the
// caller retargets listing / template / scope ids itself.
export function copyAnnotation(
  a,
  { newBaseMapId, annotationIdMap, pointIdMap, layerIdMap, templateIdMap = {} }
) {
  const copy = {
    ...prepareCopy(a),
    id: annotationIdMap[a.id],
    baseMapId: newBaseMapId,
    entityId: undefined,
    // per-base-map layers follow the copy, global layers are kept
    layerId: remapId(layerIdMap, a.layerId) ?? null,
  };

  Object.assign(
    copy,
    remapComponentAnnotationRefs(a, { templateIdMap, annotationIdMap })
  );
  remapPointIds(copy, pointIdMap);
  remapAnnotationIds(copy, annotationIdMap);

  // references the shared helpers do not cover
  [
    "systemSourceAnnotationId",
    "pathArraySourceAnnotationId",
    "offsetZoneId",
  ].forEach((key) => {
    if (a[key]) copy[key] = remapId(annotationIdMap, a[key]);
  });
  // painted part (Features/hostParts): host id
  if (typeof a.autoCreatedFrom === "string")
    copy.autoCreatedFrom = remapId(annotationIdMap, a.autoCreatedFrom);
  if (a.hostPart) {
    const hostPart = { ...a.hostPart };
    if (Array.isArray(hostPart.vertexIds))
      hostPart.vertexIds = hostPart.vertexIds.map((id) =>
        remapId(pointIdMap, id)
      );
    if (hostPart.startPointId)
      hostPart.startPointId = remapId(pointIdMap, hostPart.startPointId);
    if (hostPart.endPointId)
      hostPart.endPointId = remapId(pointIdMap, hostPart.endPointId);
    copy.hostPart = hostPart;
  }
  // ruler value cards: keyed by the segment point ids
  if (a.rulerLabelOffsets) {
    copy.rulerLabelOffsets = remapRulerLabelOffsets(
      a.rulerLabelOffsets,
      a.points,
      copy.points
    );
  }

  return copy;
}

/**
 * Duplicate a base map: new record (same folder, right after the source),
 * every version with its own copy of the image file, optionally the
 * annotations drawn on it (current scope + base-map-owned ones) with their
 * points, per-base-map layers, relations and painted mesh parts.
 *
 * `translation` is in meters, user coords (Z up), added to the 3D position.
 * Annotation points are normalized in the base map frame: they are copied
 * as is and follow the translated plane.
 *
 * Not undoable (base maps are not in UNDO_TABLES): delete the copy instead.
 */
export default async function duplicateBaseMapService({
  baseMapId,
  name,
  translation,
  withAnnotations = false,
  scopeId = null,
}) {
  const source = await db.baseMaps.get(baseMapId);
  if (!notDeleted(source) || !canDuplicateBaseMap(source)) return null;

  const newBaseMapId = nanoid();

  // versions

  const sourceVersions = (
    await db.baseMapVersions.where("baseMapId").equals(baseMapId).toArray()
  ).filter(notDeleted);
  const versionIdMap = buildIdMap(sourceVersions);

  // files: one copy per distinct file name

  const fileNames = [
    ...new Set(
      [
        source.image?.fileName,
        ...sourceVersions.map((v) => v.image?.fileName),
      ].filter(Boolean)
    ),
  ];
  const sourceFiles = await db.files.bulkGet(fileNames);
  const fileNameMap = {};
  const newFiles = [];
  const now = new Date().toISOString();
  sourceFiles.forEach((file, i) => {
    if (!file) return;
    const ext = fileNames[i].split(".").pop() || "png";
    const newFileName = `basemap_${newBaseMapId}_${nanoid()}.${ext}`;
    fileNameMap[fileNames[i]] = newFileName;
    newFiles.push({
      ...prepareCopy(file),
      fileName: newFileName,
      entityId: newBaseMapId,
    });
  });
  const copyImage = (image) =>
    image?.fileName && fileNameMap[image.fileName]
      ? { ...image, fileName: fileNameMap[image.fileName], fileUpdatedAt: now }
      : image;

  // base map record

  const delta = fromUserCoords({
    x: Number(translation?.x) || 0,
    y: Number(translation?.y) || 0,
    z: Number(translation?.z) || 0,
  });
  const position = source.position ?? { x: 0, y: 0, z: 0 };
  const { sortIndex, updates: sortIndexUpdates } =
    await getSortIndexAfter(source);

  const newBaseMap = {
    ...prepareCopy(source),
    id: newBaseMapId,
    name: name.trim(),
    image: copyImage(source.image),
    sortIndex,
    position: {
      x: (Number(position.x) || 0) + delta.x,
      y: (Number(position.y) || 0) + delta.y,
      z: (Number(position.z) || 0) + delta.z,
    },
    ...(source.createdFrom?.versionId && {
      createdFrom: {
        ...source.createdFrom,
        versionId: remapId(versionIdMap, source.createdFrom.versionId),
      },
    }),
  };
  // identity keys of the source must stay unique
  delete newBaseMap.key;
  delete newBaseMap.keyScopeId;
  delete newBaseMap.idMaster;

  const newVersions = sourceVersions.map((v) => ({
    ...prepareCopy(v),
    id: versionIdMap[v.id],
    baseMapId: newBaseMapId,
    image: copyImage(v.image),
  }));

  // annotations

  let newLayers = [];
  let newPoints = [];
  let newAnnotations = [];
  let newMeshRels = [];
  let newSubtractionRels = [];
  let newOpeningRels = [];
  let newMappingRels = [];
  let meshPaints = [];
  let annotationIdMap = {};
  const sourceHostById = {};

  if (withAnnotations) {
    const annotations = await getAnnotationsToCopy(baseMapId, scopeId);
    const annotationIds = annotations.map((a) => a.id);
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
      sourcePoints,
      sourceLayers,
      meshRels,
      subtractionRels,
      openingRels,
      mappingRels,
      sourceMeshPaints,
    ] = await Promise.all([
      pointIds.size > 0
        ? db.points
            .bulkGet([...pointIds])
            .then((rows) => rows.filter(notDeleted))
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

    annotationIdMap = buildIdMap(annotations);
    const pointIdMap = buildIdMap(sourcePoints);
    const layerIdMap = buildIdMap(sourceLayers);
    meshPaints = sourceMeshPaints;
    annotations.forEach((a) => (sourceHostById[a.id] = a));

    newLayers = sourceLayers.map((l) => ({
      ...prepareCopy(l),
      id: layerIdMap[l.id],
      baseMapId: newBaseMapId,
    }));

    newPoints = sourcePoints.map((p) => ({
      ...prepareCopy(p),
      id: pointIdMap[p.id],
      baseMapId: newBaseMapId,
    }));

    newAnnotations = annotations.map((a) =>
      copyAnnotation(a, {
        newBaseMapId,
        annotationIdMap,
        pointIdMap,
        layerIdMap,
      })
    );

    // rels: only when both endpoints are copied
    newMeshRels = meshRels
      .filter(
        (r) =>
          annotationIdMap[r.parentAnnotationId] &&
          annotationIdMap[r.meshCellAnnotationId]
      )
      .map((r) => ({
        ...prepareCopy(r),
        id: nanoid(),
        parentAnnotationId: annotationIdMap[r.parentAnnotationId],
        meshCellAnnotationId: annotationIdMap[r.meshCellAnnotationId],
      }));

    newSubtractionRels = subtractionRels
      .filter(
        (r) =>
          annotationIdMap[r.sourceAnnotationId] &&
          annotationIdMap[r.targetAnnotationId]
      )
      .map((r) => ({
        ...prepareCopy(r),
        id: nanoid(),
        sourceAnnotationId: annotationIdMap[r.sourceAnnotationId],
        targetAnnotationId: annotationIdMap[r.targetAnnotationId],
      }));

    // opening rels also reference db.points rows of the host contour
    newOpeningRels = openingRels
      .filter(
        (r) =>
          annotationIdMap[r.hostAnnotationId] &&
          annotationIdMap[r.openingAnnotationId]
      )
      .map((r) => ({
        ...prepareCopy(r),
        id: nanoid(),
        hostAnnotationId: annotationIdMap[r.hostAnnotationId],
        openingAnnotationId: annotationIdMap[r.openingAnnotationId],
        hostSegmentStartPointId: remapId(pointIdMap, r.hostSegmentStartPointId),
        hostSegmentEndPointId: remapId(pointIdMap, r.hostSegmentEndPointId),
        hostArcControlPointId: r.hostArcControlPointId
          ? remapId(pointIdMap, r.hostArcControlPointId)
          : null,
        carve:
          r.carve && Array.isArray(r.carve.notchPointIds)
            ? {
                ...r.carve,
                notchPointIds: r.carve.notchPointIds.map((id) =>
                  remapId(pointIdMap, id)
                ),
              }
            : r.carve,
      }));

    newMappingRels = mappingRels.map((r) => ({
      ...prepareCopy(r),
      id: nanoid(),
      annotationId: annotationIdMap[r.annotationId],
    }));
  }

  // write: single transaction, no undo entries

  await withoutUndo(() =>
    db.transaction(
      "rw",
      [
        db.files,
        db.baseMaps,
        db.baseMapVersions,
        db.layers,
        db.points,
        db.annotations,
        db.relAnnotationMeshCells,
        db.relAnnotationSubtractions,
        db.relAnnotationOpenings,
        db.relAnnotationMappingCategory,
        db.meshPaints,
      ],
      async () => {
        if (newFiles.length > 0) await db.files.bulkAdd(newFiles);
        if (sortIndexUpdates.length > 0)
          await db.baseMaps.bulkUpdate(sortIndexUpdates);
        await db.baseMaps.add(newBaseMap);
        if (newVersions.length > 0)
          await db.baseMapVersions.bulkAdd(newVersions);
        if (newLayers.length > 0) await db.layers.bulkAdd(newLayers);
        if (newPoints.length > 0) await db.points.bulkAdd(newPoints);
        if (newAnnotations.length > 0)
          await db.annotations.bulkAdd(newAnnotations);
        if (newMeshRels.length > 0)
          await db.relAnnotationMeshCells.bulkAdd(newMeshRels);
        if (newSubtractionRels.length > 0)
          await db.relAnnotationSubtractions.bulkAdd(newSubtractionRels);
        if (newOpeningRels.length > 0)
          await db.relAnnotationOpenings.bulkAdd(newOpeningRels);
        if (newMappingRels.length > 0)
          await db.relAnnotationMappingCategory.bulkAdd(newMappingRels);
        // Painted parts: synced AFTER the host copies were stamped by the
        // audit hook, so a fresh copy is not flagged as stale. Templates
        // and listings are shared with the source (identity maps).
        if (meshPaints.length > 0) {
          const templateIdMap = {};
          meshPaints.forEach((r) => {
            if (r.annotationTemplateId)
              templateIdMap[r.annotationTemplateId] = r.annotationTemplateId;
          });
          const newMeshPaints = buildMeshPaintCopiesForDuplicate({
            rows: meshPaints,
            annotationIdMap,
            templateIdMap,
            listingIdMap: {},
            sourceHostById,
            scopeId,
            syncedAt: new Date().toISOString(),
          }).map((r) => ({ ...r, baseMapId: newBaseMapId }));
          if (newMeshPaints.length > 0)
            await db.meshPaints.bulkAdd(newMeshPaints);
        }
      }
    )
  );

  return { baseMapId: newBaseMapId, annotationsCount: newAnnotations.length };
}
