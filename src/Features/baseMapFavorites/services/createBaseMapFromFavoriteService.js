import { nanoid } from "@reduxjs/toolkit";
import { generateKeyBetween } from "fractional-indexing";

import db, { withSystemWrite } from "App/db/db";
import { withoutUndo } from "App/db/undoManager";

import {
  buildIdMap,
  copyAnnotation,
  prepareCopy,
} from "Features/baseMaps/services/duplicateBaseMapService";
import { copyNotesAppConfig } from "Features/scopes/services/duplicateScopeService";
import { remapComponentTemplateRefs } from "Features/annotationComponents/utils/remapComponentRefs";
import { buildMeshPaintCopiesForDuplicate } from "Features/meshPaint/services/copyMeshPaintsService";

import { getBaseMapFavoriteSnapshot } from "./baseMapFavoritesDb";

const notDeleted = (r) => r && !r.deletedAt;

// Last fractional key of a list of rows, null when none is usable.
function getLastKey(rows, field) {
  const keys = rows
    .map((r) => r[field])
    .filter((key) => typeof key === "string" && key.length > 0)
    .sort();
  return keys[keys.length - 1] ?? null;
}

// Next fractional key after `last`; a malformed legacy key falls back to a
// fresh sequence rather than failing the creation.
function nextKey(last) {
  try {
    return generateKeyBetween(last, null);
  } catch {
    return generateKeyBetween(null, null);
  }
}

/**
 * Creates a base map from a favorite (Features/baseMapFavorites) in the
 * given project / scope: the base map with its versions and image files, the
 * annotations with their points, layers, relations and painted parts, and
 * NEW annotation listings carrying the templates — every row gets a fresh id.
 *
 * Everything is built in memory first, then written in ONE Dexie
 * transaction: the liveQueries of the app (base maps lists, listings,
 * annotations, 3D scene) re-run once, on the complete result. System write
 * (no per-record change notification), no undo entries: the caller notifies
 * the local change tracker once. Not undoable: delete the base map and the
 * listings instead.
 *
 * The base map keeps the 3D position / orientation of the source one.
 *
 * @param {Object} params
 * @param {string} [params.favoriteId] - favorite read from the favorites db
 * @param {Object} [params.snapshot] - snapshot passed directly instead (drawn
 *   title blocks, Features/drawnTitleBlocks); may carry `annotationFiles`,
 *   the db.files rows of its IMAGE annotations, copied along
 * @param {string} [params.name] - defaults to the name of the source base map
 * @param {string} params.projectId - target project
 * @param {string} params.scopeId - target scope (owner of the new listings)
 * @param {Object} params.baseMapsListing - target base maps folder (row)
 * @param {string} [params.createdBy] - user email, owner of the new listings
 * @returns {Promise<{baseMapId, listingIds, annotationsCount}|null>}
 */
export default async function createBaseMapFromFavoriteService({
  favoriteId,
  snapshot: snapshotArg,
  name,
  projectId,
  scopeId,
  baseMapsListing,
  createdBy,
}) {
  if (!projectId || !scopeId || !baseMapsListing?.id) return null;

  const snapshot =
    snapshotArg ?? (await getBaseMapFavoriteSnapshot(favoriteId));
  if (!snapshot?.baseMap) return null;

  const source = snapshot.baseMap;
  const newBaseMapId = nanoid();
  const now = new Date().toISOString();

  // Rows of the favorite come from another project / scope: retarget the
  // ownership fields they carry.
  const retarget = (row) => {
    if ("projectId" in row) row.projectId = projectId;
    if (row.scopeId) row.scopeId = scopeId;
    return row;
  };

  // read - target ordering (base maps folder, scope listings)

  const [siblingBaseMaps, scopeListings] = await Promise.all([
    db.baseMaps
      .where("listingId")
      .equals(baseMapsListing.id)
      .toArray()
      .then((rows) => rows.filter(notDeleted)),
    db.listings
      .where("scopeId")
      .equals(scopeId)
      .toArray()
      .then((rows) => rows.filter(notDeleted)),
  ]);

  // id maps

  const versionIdMap = buildIdMap(snapshot.versions ?? []);
  const listingIdMap = buildIdMap(snapshot.listings ?? []);
  const templateIdMap = buildIdMap(snapshot.annotationTemplates ?? []);
  const layerIdMap = buildIdMap(snapshot.layers ?? []);
  const annotationIdMap = buildIdMap(snapshot.annotations ?? []);
  const pointIdMap = buildIdMap(snapshot.points ?? []);

  // files: one copy per source file

  const fileNameMap = {};
  const newFiles = (snapshot.files ?? []).map((file) => {
    const ext = file.fileName.split(".").pop() || "png";
    const newFileName = `basemap_${newBaseMapId}_${nanoid()}.${ext}`;
    fileNameMap[file.fileName] = newFileName;
    return retarget({
      ...prepareCopy(file),
      fileName: newFileName,
      entityId: newBaseMapId,
      listingId: baseMapsListing.id,
    });
  });
  // IMAGE annotations: new file name per source file
  const annotationFileNameMap = {};
  (snapshot.annotationFiles ?? []).forEach((file) => {
    const ext = file.fileName.split(".").pop() || "png";
    annotationFileNameMap[file.fileName] = `annotation_${nanoid()}.${ext}`;
  });
  const copyImage = (image) =>
    image?.fileName && fileNameMap[image.fileName]
      ? { ...image, fileName: fileNameMap[image.fileName], fileUpdatedAt: now }
      : image;

  // base map + versions

  const newBaseMap = retarget({
    ...prepareCopy(source),
    id: newBaseMapId,
    listingId: baseMapsListing.id,
    name: name?.trim() || source.name,
    image: copyImage(source.image),
    sortIndex: nextKey(getLastKey(siblingBaseMaps, "sortIndex")),
    ...(source.createdFrom?.versionId && {
      createdFrom: {
        ...source.createdFrom,
        versionId:
          versionIdMap[source.createdFrom.versionId] ??
          source.createdFrom.versionId,
      },
    }),
  });
  // identity keys of the source must stay unique
  delete newBaseMap.key;
  delete newBaseMap.keyScopeId;
  delete newBaseMap.idMaster;

  const newVersions = (snapshot.versions ?? []).map((v) =>
    retarget({
      ...prepareCopy(v),
      id: versionIdMap[v.id],
      baseMapId: newBaseMapId,
      listingId: baseMapsListing.id,
      image: copyImage(v.image),
    })
  );

  // listings: new ones, ranked after the listings of the scope

  let lastRank = getLastKey(scopeListings, "rank");
  const newListings = (snapshot.listings ?? []).map((l) => {
    lastRank = nextKey(lastRank);
    const copy = {
      ...prepareCopy(l),
      id: listingIdMap[l.id],
      projectId,
      scopeId,
      rank: lastRank,
      ...(createdBy && { createdBy }),
    };
    // the copy is not the remote / Krnet list of the source
    delete copy.idMaster;
    delete copy.remoteSource;
    if (l.notesApp)
      copy.notesApp = copyNotesAppConfig(l.notesApp, listingIdMap);
    return copy;
  });

  const newTemplates = (snapshot.annotationTemplates ?? []).map((t) =>
    retarget({
      ...prepareCopy(t),
      id: templateIdMap[t.id],
      listingId: listingIdMap[t.listingId],
      ...(t.systemListingId && {
        systemListingId: listingIdMap[t.systemListingId] ?? t.systemListingId,
      }),
      ...remapComponentTemplateRefs(t, templateIdMap),
    })
  );

  // layers, points

  const newLayers = (snapshot.layers ?? []).map((l) =>
    retarget({
      ...prepareCopy(l),
      id: layerIdMap[l.id],
      baseMapId: newBaseMapId,
    })
  );

  // Points belong to the copy's scope: set explicitly, the creating hook
  // does not stamp it under withSystemWrite.
  const newPoints = (snapshot.points ?? []).map((p) => ({
    ...prepareCopy(p),
    id: pointIdMap[p.id],
    projectId,
    scopeId,
    baseMapId: newBaseMapId,
    listingId: listingIdMap[p.listingId] ?? null,
  }));

  // annotations

  const remapTemplateId = (id) => (id ? (templateIdMap[id] ?? id) : id);

  const newAnnotations = (snapshot.annotations ?? []).map((a) => {
    const copy = copyAnnotation(a, {
      newBaseMapId,
      annotationIdMap,
      pointIdMap,
      layerIdMap,
      templateIdMap,
    });
    copy.projectId = projectId;
    // a layer that did not follow (global layer of the source scope) falls
    // back to « Calque 0 »
    copy.layerId = a.layerId ? (layerIdMap[a.layerId] ?? null) : null;

    const newListingId = a.listingId ? listingIdMap[a.listingId] : null;
    if (newListingId) {
      copy.listingId = newListingId;
      if (a.scopeId) copy.scopeId = scopeId;
    } else if (a.isBaseMapAnnotation || a.isOffsetZone || a.isScaleSegment) {
      // owned by the base map: follows its folder, never a scope
      copy.listingId =
        a.listingId && a.listingId === source.listingId
          ? baseMapsListing.id
          : null;
      if (a.scopeId) copy.scopeId = scopeId;
    } else {
      // scope-level annotation (templateless draw, or one whose
      // business-objects listing did not follow)
      copy.listingId = null;
      copy.scopeId = scopeId;
    }

    copy.annotationTemplateId = remapTemplateId(a.annotationTemplateId);
    if (a.systemTemplateId)
      copy.systemTemplateId = remapTemplateId(a.systemTemplateId);
    if (a.systemSourceTemplateId)
      copy.systemSourceTemplateId = remapTemplateId(a.systemSourceTemplateId);
    // picture of an IMAGE annotation: its file is copied along (below)
    if (a.image?.fileName && annotationFileNameMap[a.image.fileName]) {
      copy.image = {
        ...a.image,
        fileName: annotationFileNameMap[a.image.fileName],
        fileUpdatedAt: now,
      };
    }
    return copy;
  });

  // files of the IMAGE annotations (snapshot.annotationFiles): one copy per
  // annotation using the file, owned by the new annotation
  const sourceAnnotationFilesByName = {};
  (snapshot.annotationFiles ?? []).forEach(
    (file) => (sourceAnnotationFilesByName[file.fileName] = file)
  );
  (snapshot.annotations ?? []).forEach((a) => {
    const file = sourceAnnotationFilesByName[a.image?.fileName];
    const newFileName = annotationFileNameMap[a.image?.fileName];
    if (!file || !newFileName) return;
    if (newFiles.some((f) => f.fileName === newFileName)) return;
    newFiles.push(
      retarget({
        ...prepareCopy(file),
        fileName: newFileName,
        entityId: annotationIdMap[a.id],
        listingId: listingIdMap[a.listingId] ?? null,
      })
    );
  });

  // rels: only when both endpoints followed

  const newMeshRels = (snapshot.meshRels ?? [])
    .filter(
      (r) =>
        annotationIdMap[r.parentAnnotationId] &&
        annotationIdMap[r.meshCellAnnotationId]
    )
    .map((r) =>
      retarget({
        ...prepareCopy(r),
        id: nanoid(),
        parentAnnotationId: annotationIdMap[r.parentAnnotationId],
        meshCellAnnotationId: annotationIdMap[r.meshCellAnnotationId],
      })
    );

  const newSubtractionRels = (snapshot.subtractionRels ?? [])
    .filter(
      (r) =>
        annotationIdMap[r.sourceAnnotationId] &&
        annotationIdMap[r.targetAnnotationId]
    )
    .map((r) =>
      retarget({
        ...prepareCopy(r),
        id: nanoid(),
        sourceAnnotationId: annotationIdMap[r.sourceAnnotationId],
        targetAnnotationId: annotationIdMap[r.targetAnnotationId],
      })
    );

  const remapPointId = (id) => (id ? (pointIdMap[id] ?? id) : id);

  // opening rels also reference db.points rows of the host contour
  const newOpeningRels = (snapshot.openingRels ?? [])
    .filter(
      (r) =>
        annotationIdMap[r.hostAnnotationId] &&
        annotationIdMap[r.openingAnnotationId]
    )
    .map((r) =>
      retarget({
        ...prepareCopy(r),
        id: nanoid(),
        hostAnnotationId: annotationIdMap[r.hostAnnotationId],
        openingAnnotationId: annotationIdMap[r.openingAnnotationId],
        hostSegmentStartPointId: remapPointId(r.hostSegmentStartPointId),
        hostSegmentEndPointId: remapPointId(r.hostSegmentEndPointId),
        hostArcControlPointId: r.hostArcControlPointId
          ? remapPointId(r.hostArcControlPointId)
          : null,
        carve:
          r.carve && Array.isArray(r.carve.notchPointIds)
            ? {
                ...r.carve,
                notchPointIds: r.carve.notchPointIds.map(remapPointId),
              }
            : r.carve,
      })
    );

  const newMappingRels = (snapshot.mappingRels ?? [])
    .filter((r) => annotationIdMap[r.annotationId])
    .map((r) =>
      retarget({
        ...prepareCopy(r),
        id: nanoid(),
        annotationId: annotationIdMap[r.annotationId],
      })
    );

  const sourceHostById = {};
  (snapshot.annotations ?? []).forEach((a) => (sourceHostById[a.id] = a));

  // write: single transaction

  await withSystemWrite(() =>
    withoutUndo(() =>
      db.transaction(
        "rw",
        [
          db.files,
          db.baseMaps,
          db.baseMapVersions,
          db.listings,
          db.annotationTemplates,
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
          await db.baseMaps.add(newBaseMap);
          if (newVersions.length > 0)
            await db.baseMapVersions.bulkAdd(newVersions);
          if (newListings.length > 0) await db.listings.bulkAdd(newListings);
          if (newTemplates.length > 0)
            await db.annotationTemplates.bulkAdd(newTemplates);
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
          // audit hook, so a fresh copy is not flagged « à vérifier ».
          const newMeshPaints = buildMeshPaintCopiesForDuplicate({
            rows: snapshot.meshPaints ?? [],
            annotationIdMap,
            templateIdMap,
            listingIdMap,
            sourceHostById,
            scopeId,
            syncedAt: new Date().toISOString(),
          }).map((r) => ({
            ...r,
            baseMapId: newBaseMapId,
            ...("projectId" in r && { projectId }),
          }));
          if (newMeshPaints.length > 0)
            await db.meshPaints.bulkAdd(newMeshPaints);
        }
      )
    )
  );

  return {
    baseMapId: newBaseMapId,
    listingIds: newListings.map((l) => l.id),
    annotationsCount: newAnnotations.length,
  };
}
