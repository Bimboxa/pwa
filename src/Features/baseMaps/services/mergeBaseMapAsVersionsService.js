import { nanoid } from "@reduxjs/toolkit";
import { generateKeyBetween } from "fractional-indexing";

import db, { withSystemWrite } from "App/db/db";
import { withoutUndo, clearUndo } from "App/db/undoManager";

import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import { setHiddenVersionIds } from "Features/baseMapEditor/baseMapEditorSlice";
import { notifyLocalChange } from "Features/remoteScopeConfigurations/services/localChangeTracker";

import applySimilarityToAnnotation, {
  mapNormalizedPoint,
} from "Features/annotations/utils/applySimilarityToAnnotation";
import collectReferencedPointIds from "Features/annotations/utils/collectReferencedPointIds";
import getBaseMapImageSizeFromRecord from "Features/baseMaps/utils/getBaseMapImageSizeFromRecord";
import getBaseMapMergeTransform, {
  IDENTITY_SIMILARITY,
  applySimilarityPx,
  composeSimilarity,
  similarityToPixelAffine,
} from "Features/baseMaps/utils/getBaseMapMergeTransform";
import {
  getPrintZonePxPerPt,
  resolvePrintZone,
} from "Features/baseMaps/utils/printZone";
import { attachMeshPaintPointsUpdatedAt } from "Features/meshPaint/services/copyMeshPaintsService";
import applyAffineToPaintGeometry from "Features/meshPaint/utils/applyAffineToPaintGeometry";
import { isMeshPaintStale } from "Features/meshPaint/utils/resolveMeshPaints";

// A base map (`source`) dropped ON another one (`target`) becomes one version
// of the target per version it had:
//
// - the versions are re-parented, their transform composed with the placement
//   of the source inside the target reference frame (relative position /
//   rotation / scale kept when the base maps are parallel, see
//   getBaseMapMergeTransform); the image files are kept as they are;
// - everything drawn on the source (annotations, points, layers, painted
//   parts, photos…) moves to the target, re-expressed in its frame through the
//   same similarity, so an annotation stays glued to its image;
// - the source base map row is soft-deleted (alone: nothing is left on it).
//
// baseMaps / baseMapVersions are not undoable: like the PDF regeneration, the
// whole write skips the undo stack, which is then dropped (a partial undo
// would leave annotations in a mixed frame).

export const LEGACY_SOURCE_VERSION_KEY = "__SOURCE__";

const isPt = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);

// Base maps that carry more than an image, in a frame of their own.
const SPECIAL_FLAGS = [
  "isBlocksBaseMap",
  "isDetail",
  "isPhoto",
  "isReconstruction3d",
  "scene3d",
  "localScan",
];

// An orthomosaic keeps its frame (and its unit orthophotos) when it RECEIVES
// a version: allowed as a target. As a source its unit orthophotos would be
// left behind: refused.
const SOURCE_ONLY_FLAGS = ["isOrthophoto"];

// Why `source` cannot become a version of `target` (null = allowed). Pure on
// the rows (BaseMap instances or raw records) so the lists can gate the drop.
export function getMergeBaseMapsIneligibilityReason(source, target) {
  if (!source || !target) return "Fond de plan introuvable.";
  if (source.id === target.id) return "Même fond de plan.";
  if (source.projectId !== target.projectId) {
    return "Les fonds de plan n'appartiennent pas au même projet.";
  }
  for (const baseMap of [source, target]) {
    if (SPECIAL_FLAGS.some((flag) => Boolean(baseMap[flag]))) {
      return "Seuls les fonds de plan image peuvent être convertis en version.";
    }
  }
  if (SOURCE_ONLY_FLAGS.some((flag) => Boolean(source[flag]))) {
    return "Un fond de plan orthophoto ne peut pas être converti en version.";
  }
  return null;
}

export function canMergeBaseMaps(source, target) {
  return getMergeBaseMapsIneligibilityReason(source, target) === null;
}

// Record -> the minimal shape the placement helpers read (reference size).
function toFrameBaseMap(record, versions) {
  const size = getBaseMapImageSizeFromRecord(record, versions);
  return {
    ...record,
    getImageSize: () => size,
    getMeterByPx: () => record.meterByPx,
  };
}

function sortVersions(versions) {
  return [...versions].sort((a, b) =>
    (a.fractionalIndex || "") < (b.fractionalIndex || "") ? -1 : 1
  );
}

async function loadLiveVersions(baseMapId) {
  return sortVersions(
    (
      await db.baseMapVersions.where("baseMapId").equals(baseMapId).toArray()
    ).filter((v) => !v.deletedAt)
  );
}

// Page-pt -> image-px scale of the texts of a base map (its print zone,
// resolved like BaseMap.getPrintZone; fallback = the long side of the
// reference image, only meaningful as a ratio).
function getTextScale(record, size) {
  const zone = resolvePrintZone({
    printZone: record.printZone,
    createdFrom: record.createdFrom,
    imageSize: size,
  });
  return getPrintZonePxPerPt(zone) ?? Math.max(size.width, size.height) / 1000;
}

// Everything the dialog needs before the user confirms.
export async function getMergeBaseMapAsVersionsPreview({
  sourceBaseMapId,
  targetBaseMapId,
}) {
  const [source, target] = await Promise.all([
    db.baseMaps.get(sourceBaseMapId),
    db.baseMaps.get(targetBaseMapId),
  ]);
  const reason = getMergeBaseMapsIneligibilityReason(source, target);
  if (reason) return { reason };

  const [sourceVersions, targetVersions] = await Promise.all([
    loadLiveVersions(sourceBaseMapId),
    loadLiveVersions(targetBaseMapId),
  ]);
  const placement = getBaseMapMergeTransform({
    source: toFrameBaseMap(source, sourceVersions),
    target: toFrameBaseMap(target, targetVersions),
  });
  if (!placement) return { reason: "Taille d'image inconnue." };

  const annotationsCount = await db.annotations
    .where("baseMapId")
    .equals(sourceBaseMapId)
    .filter((a) => !a.deletedAt)
    .count();

  return {
    reason: null,
    source,
    target,
    sourceVersions,
    targetVersions,
    placement,
    annotationsCount,
  };
}

export default async function mergeBaseMapAsVersionsService({
  sourceBaseMapId,
  targetBaseMapId,
  targetName,
  versionLabelsById = {},
  dispatch,
}) {
  const preview = await getMergeBaseMapAsVersionsPreview({
    sourceBaseMapId,
    targetBaseMapId,
  });
  if (preview.reason) throw new Error(preview.reason);
  const { source, target, sourceVersions, targetVersions, placement } = preview;
  const similarity = placement.similarity;

  const sourceSize = getBaseMapImageSizeFromRecord(source, sourceVersions);
  const targetSize = getBaseMapImageSizeFromRecord(target, targetVersions);
  const ctx = { similarity, sourceSize, targetSize };
  const N = (p) => mapNormalizedPoint(p, ctx);
  const affine = similarityToPixelAffine(similarity);
  const fontRatio =
    (similarity.scale * getTextScale(source, sourceSize)) /
    getTextScale(target, targetSize);

  const moveListing = (row) =>
    row.listingId === source.listingId ? target.listingId : row.listingId;
  // Key of the single implicit version of a legacy source (no version row).
  const labelOf = (version, fallback) => {
    const label =
      versionLabelsById[version.id] ??
      (version.isLegacySource
        ? versionLabelsById[LEGACY_SOURCE_VERSION_KEY]
        : undefined);
    return typeof label === "string" && label.trim() ? label.trim() : fallback;
  };

  // --- versions ---
  // Legacy base maps (no version row): the record image is their only image.
  const versionsToPut = [];
  const baseMapChanges = {};
  let lastIndex = targetVersions.at(-1)?.fractionalIndex ?? null;
  const nextIndex = () => {
    lastIndex = generateKeyBetween(lastIndex, null);
    return lastIndex;
  };

  if (targetVersions.length === 0) {
    if (!target.image)
      throw new Error("Le fond de plan cible n'a pas d'image.");
    versionsToPut.push({
      id: nanoid(),
      baseMapId: target.id,
      projectId: target.projectId,
      listingId: target.listingId,
      label: "Image d'origine",
      fractionalIndex: nextIndex(),
      isActive: false,
      image: target.image,
      transform: { ...IDENTITY_SIMILARITY },
    });
    baseMapChanges.refWidth = targetSize.width;
    baseMapChanges.refHeight = targetSize.height;
  }

  const incoming =
    sourceVersions.length > 0
      ? sourceVersions
      : source.image
        ? [
            {
              id: nanoid(),
              isLegacySource: true,
              projectId: source.projectId,
              label: source.name,
              isActive: true,
              image: source.image,
              transform: { ...IDENTITY_SIMILARITY },
            },
          ]
        : [];
  if (incoming.length === 0) {
    throw new Error("Le fond de plan déposé n'a pas d'image.");
  }
  const activeIncoming = incoming.find((v) => v.isActive) ?? incoming[0];
  const multi = incoming.length > 1;
  for (const version of incoming) {
    const fallback = multi
      ? `${source.name} – ${version.label || "Sans nom"}`
      : source.name || version.label || "Nouvelle version";
    const versionRow = { ...version };
    delete versionRow.isLegacySource;
    versionsToPut.push({
      ...versionRow,
      baseMapId: target.id,
      listingId: target.listingId,
      label: labelOf(version, fallback),
      fractionalIndex: nextIndex(),
      isActive: version.id === activeIncoming.id,
      transform: composeSimilarity(
        similarity,
        version.transform ?? IDENTITY_SIMILARITY
      ),
    });
  }
  const targetVersionUpdates = targetVersions.map((v) => ({
    key: v.id,
    changes: {
      isActive: false,
      ...(labelOf(v, v.label) !== v.label
        ? { label: labelOf(v, v.label) }
        : {}),
    },
  }));
  const incomingFileNames = incoming
    .map((v) => v.image?.fileName)
    .filter(Boolean);

  if (typeof targetName === "string" && targetName.trim()) {
    if (targetName.trim() !== target.name) {
      baseMapChanges.name = targetName.trim();
    }
  }

  // --- annotations and points (reads outside the transaction) ---
  const annotations = (
    await db.annotations.where("baseMapId").equals(source.id).toArray()
  ).filter((a) => !a.deletedAt);
  const annotationIds = new Set(annotations.map((a) => a.id));
  const referencedIds = collectReferencedPointIds(annotations);
  const pointsByBaseMap = (
    await db.points.where("baseMapId").equals(source.id).toArray()
  ).filter((p) => !p.deletedAt);
  const pointIdSet = new Set(pointsByBaseMap.map((p) => p.id));
  const missingIds = [...referencedIds].filter((id) => !pointIdSet.has(id));
  const extraPoints = (await db.points.bulkGet(missingIds)).filter(
    (p) => p && !p.deletedAt
  );
  const candidatePoints = [...pointsByBaseMap, ...extraPoints];

  // A point also referenced by an annotation of ANOTHER base map is not
  // moved: it is forked for the moved annotations.
  const foreignAnnotations = (
    await db.annotations
      .where("projectId")
      .equals(source.projectId)
      .filter(
        (a) =>
          !a.deletedAt &&
          !annotationIds.has(a.id) &&
          a.baseMapId &&
          a.baseMapId !== source.id
      )
      .toArray()
  ).filter(Boolean);
  const foreignReferenced = collectReferencedPointIds(foreignAnnotations);
  const pointIdMap = {};
  const pointsToPut = [];
  for (const point of candidatePoints) {
    const mapped = N({ x: point.x ?? 0, y: point.y ?? 0 });
    const moved = {
      ...point,
      x: mapped.x,
      y: mapped.y,
      baseMapId: target.id,
      listingId: moveListing(point),
    };
    if (foreignReferenced.has(point.id)) {
      const newId = nanoid();
      pointIdMap[point.id] = newId;
      pointsToPut.push({ ...moved, id: newId });
    } else {
      pointsToPut.push(moved);
    }
  }

  const annotationsToPut = annotations.map((annotation) => {
    const next = applySimilarityToAnnotation(annotation, {
      ...ctx,
      pointIdMap,
      fontRatio,
    });
    next.baseMapId = target.id;
    next.listingId = moveListing(annotation);
    // A link / detail mark drawn on the source and pointing at the target
    // would now point at its own base map.
    if (next.linkedBaseMapId === target.id) next.linkedBaseMapId = null;
    if (next.detailBaseMapId === target.id) next.detailBaseMapId = null;
    return next;
  });

  // Marks drawn on OTHER base maps and pointing at the source.
  const inboundLinkUpdates = foreignAnnotations
    .filter(
      (a) => a.detailBaseMapId === source.id || a.linkedBaseMapId === source.id
    )
    .map((a) => {
      const selfLink = a.baseMapId === target.id;
      const nextId = selfLink ? null : target.id;
      return {
        key: a.id,
        changes: {
          ...(a.detailBaseMapId === source.id
            ? { detailBaseMapId: nextId }
            : {}),
          ...(a.linkedBaseMapId === source.id
            ? { linkedBaseMapId: nextId }
            : {}),
        },
      };
    });

  // --- layers (per base map): they follow, so `layerId` stays valid ---
  const layers = (
    await db.layers.where("baseMapId").equals(source.id).toArray()
  ).filter((l) => !l.deletedAt);
  const layerUpdates = layers.map((l) => ({
    key: l.id,
    changes: { baseMapId: target.id },
  }));

  // --- photos ---
  const photos = (
    await db.photos.where("baseMapId").equals(source.id).toArray()
  ).filter((p) => !p.deletedAt);
  const photoUpdates = photos.map((p) => ({
    key: p.id,
    changes: {
      baseMapId: target.id,
      ...(isPt(p.point) ? { point: { ...p.point, ...N(p.point) } } : {}),
      // local metre frame, y up, counter-clockwise
      ...(Number.isFinite(p.directionDeg) && similarity.rotation
        ? { directionDeg: p.directionDeg - similarity.rotation }
        : {}),
    },
  }));

  // --- photo plans calibrated on the source ---
  const photoPlans = (
    await db.photoPlans.where("projectId").equals(source.projectId).toArray()
  ).filter(
    (pp) => !pp.deletedAt && pp.calibrationInputs?.planBaseMapId === source.id
  );
  const photoPlanUpdates = photoPlans.map((pp) => {
    const targets = pp.calibrationInputs.planTargets ?? {};
    const nextTargets = {};
    for (const [key, v] of Object.entries(targets)) {
      nextTargets[key] = isPt(v) ? { ...v, ...N(v) } : v;
    }
    return {
      key: pp.id,
      changes: {
        calibrationInputs: {
          ...pp.calibrationInputs,
          planBaseMapId: target.id,
          planTargets: nextTargets,
        },
        calibration: null,
      },
    };
  });

  // --- comments located on the source ---
  const comments = (
    await db.comments.where("projectId").equals(source.projectId).toArray()
  ).filter((c) => !c.deletedAt && c.location?.baseMapId === source.id);
  const commentUpdates = comments.map((c) => ({
    key: c.id,
    changes: {
      location: {
        ...c.location,
        baseMapId: target.id,
        ...(isPt(c.location.point)
          ? { point: { ...c.location.point, ...N(c.location.point) } }
          : {}),
      },
    },
  }));

  // --- business object relations: at most one main per (object, base map) ---
  const rels = (
    await db.relsBusinessObjectAnnotation
      .where("projectId")
      .equals(source.projectId)
      .toArray()
  ).filter((r) => !r.deletedAt);
  const targetMainObjectIds = new Set(
    rels
      .filter((r) => r.baseMapId === target.id && r.isMain)
      .map((r) => r.businessObjectId)
  );
  const relUpdates = rels
    .filter((r) => r.baseMapId === source.id)
    .map((r) => {
      const keepsMain =
        r.isMain && !targetMainObjectIds.has(r.businessObjectId);
      if (keepsMain) targetMainObjectIds.add(r.businessObjectId);
      return {
        key: r.id,
        changes: {
          baseMapId: target.id,
          ...(r.isMain && !keepsMain ? { isMain: false } : {}),
        },
      };
    });

  // --- saved views ---
  const baseMapViews = (
    await db.baseMapViews.where("baseMapId").equals(source.id).toArray()
  ).filter((v) => !v.deletedAt);
  const baseMapViewUpdates = baseMapViews.map((v) => ({
    key: v.id,
    changes: {
      baseMapId: target.id,
      ...(v.baseMap ? { baseMap: { ...v.baseMap, id: target.id } } : {}),
    },
  }));

  // --- portfolio containers (viewBox in reference px, axis-aligned) ---
  const mapBox = ({ x = 0, y = 0, width = 0, height = 0 }) => {
    const corners = [
      { x, y },
      { x: x + width, y },
      { x, y: y + height },
      { x: x + width, y: y + height },
    ].map((p) => applySimilarityPx(similarity, p));
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return {
      x: minX,
      y: minY,
      width: Math.max(...xs) - minX,
      height: Math.max(...ys) - minY,
    };
  };
  const containers = (
    await db.portfolioBaseMapContainers
      .where("projectId")
      .equals(source.projectId)
      .toArray()
  ).filter((c) => !c.deletedAt && c.baseMapId === source.id);
  const containerUpdates = containers.map((c) => ({
    key: c.id,
    changes: {
      baseMapId: target.id,
      ...(c.viewBox ? { viewBox: { ...c.viewBox, ...mapBox(c.viewBox) } } : {}),
    },
  }));

  // --- points of view ---
  const replaceId = (id) => (id === source.id ? target.id : id);
  const replaceIds = (ids) =>
    Array.isArray(ids) ? [...new Set(ids.map(replaceId))] : ids;
  const povs = (
    await db.povs.where("projectId").equals(source.projectId).toArray()
  ).filter((p) => {
    if (p.deletedAt || !p.baseMaps) return false;
    const b = p.baseMaps;
    return (
      b.mainBaseMapId === source.id ||
      b.visibleBaseMapIds?.includes(source.id) ||
      b.visibleBaseMapIdsIn3d?.includes(source.id) ||
      Boolean(b.activeVersionIdByBaseMapId?.[source.id])
    );
  });
  const povUpdates = povs.map((p) => {
    const b = p.baseMaps;
    const wasMain = b.mainBaseMapId === source.id;
    const activeVersionIds = { ...(b.activeVersionIdByBaseMapId ?? {}) };
    const sourceActive = activeVersionIds[source.id];
    delete activeVersionIds[source.id];
    // The view framed on the source keeps showing its image.
    if (wasMain && sourceActive) activeVersionIds[target.id] = sourceActive;
    const changes = {
      baseMaps: {
        ...b,
        mainBaseMapId: replaceId(b.mainBaseMapId),
        visibleBaseMapIds: replaceIds(b.visibleBaseMapIds),
        visibleBaseMapIdsIn3d: replaceIds(b.visibleBaseMapIdsIn3d),
        ...(b.activeVersionIdByBaseMapId
          ? { activeVersionIdByBaseMapId: activeVersionIds }
          : {}),
      },
    };
    const footprint = p.camera2d?.footprint;
    if (wasMain && footprint) {
      const center = applySimilarityPx(similarity, {
        x: footprint.cx ?? 0,
        y: footprint.cy ?? 0,
      });
      changes.camera2d = {
        ...p.camera2d,
        footprint: {
          ...footprint,
          cx: center.x,
          cy: center.y,
          ...(Number.isFinite(footprint.width)
            ? { width: footprint.width * similarity.scale }
            : {}),
          ...(Number.isFinite(footprint.height)
            ? { height: footprint.height * similarity.scale }
            : {}),
        },
      };
    }
    return { key: p.id, changes };
  });

  // --- painted mesh parts ([nx, ny, z] points + normals) ---
  const meshPaints = (
    await db.meshPaints.where("baseMapId").equals(source.id).toArray()
  ).filter((r) => !r.deletedAt);
  const paintedHostIds = new Set(meshPaints.map((r) => r.hostAnnotationId));
  const hostById = new Map(
    (
      await attachMeshPaintPointsUpdatedAt(
        annotations.filter((a) => paintedHostIds.has(a.id))
      )
    ).map((a) => [a.id, a])
  );
  const sourceMeterByPx = Number(source.meterByPx) || 1;
  const paintMetrics = {
    imageWidth: sourceSize.width,
    imageHeight: sourceSize.height,
    meterByPx: sourceMeterByPx,
  };
  const paintTargetMetrics = {
    imageWidth: targetSize.width,
    imageHeight: targetSize.height,
    meterByPx: Number(target.meterByPx) || sourceMeterByPx / similarity.scale,
  };
  const buildMeshPaintsToPut = (syncedAt) =>
    meshPaints.map((row) => {
      const keepInSync =
        row.sync && !isMeshPaintStale(row, hostById.get(row.hostAnnotationId));
      return {
        ...row,
        baseMapId: target.id,
        geometry: applyAffineToPaintGeometry({
          partType: row.partType,
          geometry: row.geometry,
          affine,
          imageSize: sourceSize,
          targetImageSize: targetSize,
          metrics: paintMetrics,
          targetMetrics: paintTargetMetrics,
        }),
        ...(row.sync
          ? {
              sync: {
                ...row.sync,
                geomHash: null,
                ...(keepInSync ? { syncedAt } : {}),
              },
            }
          : {}),
      };
    });

  // --- write ---
  await withSystemWrite(() =>
    withoutUndo(() =>
      db.transaction(
        "rw",
        [
          db.files,
          db.baseMaps,
          db.baseMapVersions,
          db.points,
          db.annotations,
          db.layers,
          db.photos,
          db.photoPlans,
          db.comments,
          db.relsBusinessObjectAnnotation,
          db.baseMapViews,
          db.portfolioBaseMapContainers,
          db.povs,
          db.meshPaints,
        ],
        async () => {
          if (targetVersionUpdates.length > 0) {
            await db.baseMapVersions.bulkUpdate(targetVersionUpdates);
          }
          await db.baseMapVersions.bulkPut(versionsToPut);

          // Image files: kept as they are, re-attached to the target.
          const fileChanges = {
            entityId: target.id,
            listingId: target.listingId,
          };
          await db.files
            .where("entityId")
            .equals(source.id)
            .modify(fileChanges);
          if (incomingFileNames.length > 0) {
            await db.files
              .where("fileName")
              .anyOf(incomingFileNames)
              .modify(fileChanges);
          }

          if (Object.keys(baseMapChanges).length > 0) {
            await db.baseMaps.update(target.id, baseMapChanges);
          }
          if (pointsToPut.length > 0) await db.points.bulkPut(pointsToPut);
          if (annotationsToPut.length > 0) {
            await db.annotations.bulkPut(annotationsToPut);
          }
          const bulkUpdates = [
            [db.annotations, inboundLinkUpdates],
            [db.layers, layerUpdates],
            [db.photos, photoUpdates],
            [db.photoPlans, photoPlanUpdates],
            [db.comments, commentUpdates],
            [db.relsBusinessObjectAnnotation, relUpdates],
            [db.baseMapViews, baseMapViewUpdates],
            [db.portfolioBaseMapContainers, containerUpdates],
            [db.povs, povUpdates],
          ];
          for (const [table, updates] of bulkUpdates) {
            if (updates.length > 0) await table.bulkUpdate(updates);
          }
          if (meshPaints.length > 0) {
            // After the host writes: their new updatedAt must not flag the
            // paints that were in sync.
            await db.meshPaints.bulkPut(
              buildMeshPaintsToPut(new Date().toISOString())
            );
          }
          // Soft delete of the row alone: nothing is left on it.
          await db.baseMaps.delete(source.id);
        }
      )
    )
  );

  clearUndo();
  notifyLocalChange();

  const activeVersionId = activeIncoming.id;
  dispatch?.(
    setHiddenVersionIds(
      [...targetVersions, ...versionsToPut]
        .map((v) => v.id)
        .filter((id) => id !== activeVersionId)
    )
  );
  dispatch?.(triggerEntitiesTableUpdate("baseMaps"));
  dispatch?.(triggerBaseMapsUpdate());
  dispatch?.(triggerAnnotationsUpdate());

  return {
    targetBaseMapId: target.id,
    activeVersionId,
    placement,
    counts: {
      versions: incoming.length,
      annotations: annotationsToPut.length,
      points: pointsToPut.length,
    },
  };
}
