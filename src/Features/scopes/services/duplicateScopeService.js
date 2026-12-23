import { remapComponentAnnotationRefs, remapComponentTemplateRefs } from "Features/annotationComponents/utils/remapComponentRefs";
import { nanoid } from "@reduxjs/toolkit";

import db, { withSystemWrite } from "App/db/db";
import { withoutUndo } from "App/db/undoManager";

import collectReferencedPointIds from "Features/annotations/utils/collectReferencedPointIds";
import { isScopeBoundAnnotationInScope } from "Features/annotations/utils/templatelessAnnotations";
import {
  remapPointIds,
  remapAnnotationIds,
} from "Features/annotations/utils/remapAnnotationRefs";
import remapNotesAppListingRefs, {
  remapNotesAppStateModelIds,
} from "Features/notesApp/utils/remapNotesAppListingRefs";
import {
  buildMeshPaintCopiesForDuplicate,
  getLiveMeshPaintsByHostIds,
} from "Features/meshPaint/services/copyMeshPaintsService";

export const NO_LAYER_ID = "__no_layer__";
export const NO_TEMPLATE_KEY_PREFIX = "__no_template__:";

export function getAnnotationTemplateKey(annotation) {
  return (
    annotation.annotationTemplateId ??
    NO_TEMPLATE_KEY_PREFIX + annotation.listingId
  );
}

export function getAnnotationLayerKey(annotation, liveLayerIds) {
  // a layerId pointing at a soft-deleted layer behaves as "Calque 0",
  // both in the dialog counts and in the copy filter.
  return annotation.layerId && liveLayerIds.has(annotation.layerId)
    ? annotation.layerId
    : NO_LAYER_ID;
}

// Every copy is born as a fresh record of the current user: the db "creating"
// audit hook re-stamps createdAt / createdByUserIdMaster once these fields are
// removed (it runs even under withSystemWrite). Shared with
// copyListingsToScopeService (« Krto source » copy at scope creation).
export function prepareCopy(record, createdBy) {
  const copy = { ...record };
  delete copy.createdAt;
  delete copy.updatedAt;
  delete copy.createdByUserIdMaster;
  delete copy.updatedByUserIdMaster;
  delete copy.deletedAt;
  delete copy.deletedByUserIdMaster;
  if ("createdBy" in copy) copy.createdBy = createdBy;
  return copy;
}

const notDeleted = (r) => r && !r.deletedAt;

// Krnet configuration of a copied listing: the config (settings + state
// models) is kept, the LINK is dropped — the copy is not the Krnet list
// (idMaster) and state models are Supabase rows with a global primary key,
// so they get fresh ids (the `state` fields follow). Listing refs are
// remapped through the listing id map.
export function copyNotesAppConfig(notesApp, listingIdMap) {
  if (!notesApp) return undefined;
  const stateModelIdMap = {};
  (notesApp.stateModels ?? []).forEach((sm) => {
    if (sm?.id) stateModelIdMap[sm.id] = nanoid();
  });
  const remapped = remapNotesAppStateModelIds(notesApp, stateModelIdMap);
  return {
    settings: remapNotesAppListingRefs(remapped.settings ?? {}, listingIdMap),
    stateModels: (remapped.stateModels ?? [])
      .filter((sm) => sm && !sm.deletedAt)
      .map((sm) => ({
        ...sm,
        listingStateModelId: null,
        isLocalOnly: true,
      })),
    entityModelId: null,
    icon: notesApp.icon ?? null,
    color: notesApp.color ?? null,
    remoteUpdatedAt: 0,
    localUpdatedAt: null,
  };
}

/**
 * Duplicate a scope: new ids for every record (scope, listings, templates,
 * layers, entities, annotations, points, rels, baseMapViews, dimensions3d,
 * painted mesh parts), single bulk transaction, ownership reassigned to the
 * current user.
 *
 * Filters (disabled = unchecked in the dialog, empty array = keep everything):
 * - disabledBaseMapIds: annotations of these baseMaps are skipped.
 * - disabledLayerIds: layer ids and/or NO_LAYER_ID; unchecked layers are not
 *   recreated and their annotations are skipped.
 * - disabledTemplateKeys: template ids and/or NO_TEMPLATE_KEY_PREFIX+listingId;
 *   a listing with every displayed template key unchecked is not recreated.
 *
 * BaseMaps themselves are project-level and shared, never duplicated.
 * Soft-deleted records are never copied.
 */
export default async function duplicateScopeService({
  scope,
  name,
  createdBy,
  createdByTrigram = null,
  disabledBaseMapIds = [],
  disabledLayerIds = [],
  disabledTemplateKeys = [],
}) {
  // read - scoped listings

  const sourceListings = (
    await db.listings.where("scopeId").equals(scope.id).toArray()
  ).filter(notDeleted);
  const listingIds = sourceListings.map((l) => l.id);

  // read - scope content (parallel)

  // templateless annotations ("Dessin" tool): no listing, scoped by their
  // own scopeId (not indexed). Always copied, base map / layer filters apart.
  const sourceTemplatelessAnnotations = (
    await db.annotations.where("projectId").equals(scope.projectId).toArray()
  ).filter((a) => notDeleted(a) && isScopeBoundAnnotationInScope(a, scope.id));

  const sourceBlocks = (
    await db.blocks.where("scopeId").equals(scope.id).toArray()
  ).filter(notDeleted);

  const sourceReferencePoints = (
    await db.referencePoints.where("scopeId").equals(scope.id).toArray()
  ).filter(notDeleted);

  const sourceAnchorNetworks = (
    await db.anchorNetworks.where("scopeId").equals(scope.id).toArray()
  ).filter(notDeleted);

  const sourceAnnotationGroups = (
    await db.annotationGroups.where("scopeId").equals(scope.id).toArray()
  ).filter(notDeleted);

  const [
    sourceTemplates,
    sourceAnnotationsAll,
    sourceLayers,
    sourceBaseMapViews,
    sourceDimensions3d,
    sourceScopeConfig,
    sourceScopeResources,
  ] = await Promise.all([
    listingIds.length > 0
      ? db.annotationTemplates
          .where("listingId")
          .anyOf(listingIds)
          .toArray()
          .then((rows) => rows.filter(notDeleted))
      : [],
    listingIds.length > 0
      ? db.annotations
          .where("listingId")
          .anyOf(listingIds)
          .toArray()
          .then((rows) => rows.filter(notDeleted))
      : [],
    db.layers
      .where("scopeId")
      .equals(scope.id)
      .toArray()
      .then((rows) => rows.filter(notDeleted)),
    db.baseMapViews
      .where("scopeId")
      .equals(scope.id)
      .toArray()
      .then((rows) => rows.filter(notDeleted)),
    db.dimensions3d
      .where("scopeId")
      .equals(scope.id)
      .toArray()
      .then((rows) => rows.filter(notDeleted)),
    db.scopeConfigs.where("scopeId").equals(scope.id).first(),
    // SCOPE-scoped resources follow the duplicate (PROJECT / GLOBAL ones are
    // visible from the copy anyway).
    db.resources
      .where("scopeId")
      .equals(scope.id)
      .toArray()
      .then((rows) =>
        rows.filter((r) => notDeleted(r) && r.visibility === "SCOPE")
      ),
  ]);

  const liveLayerIds = new Set(sourceLayers.map((l) => l.id));

  // filter annotations (AND of the three filters)

  const disabledBaseMapSet = new Set(disabledBaseMapIds);
  const disabledLayerSet = new Set(disabledLayerIds);
  const disabledTemplateSet = new Set(disabledTemplateKeys);

  let keptAnnotations = sourceAnnotationsAll.filter((a) => {
    if (disabledBaseMapSet.has(a.baseMapId)) return false;
    if (disabledLayerSet.has(getAnnotationLayerKey(a, liveLayerIds)))
      return false;
    if (disabledTemplateSet.has(getAnnotationTemplateKey(a))) return false;
    return true;
  });

  // filtered structure: a listing is recreated iff at least one of its
  // annotation-bearing template keys is checked; its templates are recreated
  // unless explicitly unchecked (annotation-less templates are kept to
  // preserve the listing's authoring palette).

  const displayedTemplateKeysByListingId = {};
  sourceAnnotationsAll.forEach((a) => {
    if (!displayedTemplateKeysByListingId[a.listingId])
      displayedTemplateKeysByListingId[a.listingId] = new Set();
    displayedTemplateKeysByListingId[a.listingId].add(
      getAnnotationTemplateKey(a)
    );
  });

  const listingsToCopy = sourceListings.filter((l) => {
    const keys = displayedTemplateKeysByListingId[l.id];
    if (!keys) return false; // no annotations at all -> not shown, not copied
    return [...keys].some((key) => !disabledTemplateSet.has(key));
  });
  const listingIdsToCopy = new Set(listingsToCopy.map((l) => l.id));

  // annotations of dropped listings are dropped too (their proxies as well)
  keptAnnotations = keptAnnotations.filter((a) =>
    listingIdsToCopy.has(a.listingId)
  );

  keptAnnotations = [
    ...keptAnnotations,
    ...sourceTemplatelessAnnotations.filter(
      (a) =>
        !disabledBaseMapSet.has(a.baseMapId) &&
        !disabledLayerSet.has(getAnnotationLayerKey(a, liveLayerIds))
    ),
  ];

  const templatesToCopy = sourceTemplates.filter(
    (t) => listingIdsToCopy.has(t.listingId) && !disabledTemplateSet.has(t.id)
  );

  const layersToCopy = sourceLayers.filter((l) => !disabledLayerSet.has(l.id));

  const baseMapViewsToCopy = sourceBaseMapViews.filter(
    (v) => !disabledBaseMapSet.has(v.baseMapId)
  );

  // read - points, entities, rels of kept annotations (parallel)

  const keptAnnotationIds = keptAnnotations.map((a) => a.id);
  const pointIds = collectReferencedPointIds(keptAnnotations);

  const entityIdsByTable = {};
  const listingById = {};
  sourceListings.forEach((l) => (listingById[l.id] = l));
  keptAnnotations.forEach((a) => {
    if (!a.entityId) return;
    const listing = listingById[a.listingId];
    const table =
      listing?.table ?? listing?.entityModel?.defaultTable ?? "entities";
    if (!entityIdsByTable[table]) entityIdsByTable[table] = new Set();
    entityIdsByTable[table].add(a.entityId);
  });

  const [
    sourcePoints,
    meshRels,
    subtractionRels,
    openingRels,
    mappingRels,
    meshPaints,
    entityGroups,
  ] = await Promise.all([
    pointIds.size > 0
      ? db.points.bulkGet([...pointIds]).then((rows) => rows.filter(notDeleted))
      : [],
    keptAnnotationIds.length > 0
      ? db.relAnnotationMeshCells
          .where("parentAnnotationId")
          .anyOf(keptAnnotationIds)
          .toArray()
          .then((rows) => rows.filter(notDeleted))
      : [],
    keptAnnotationIds.length > 0
      ? db.relAnnotationSubtractions
          .where("sourceAnnotationId")
          .anyOf(keptAnnotationIds)
          .toArray()
          .then((rows) => rows.filter(notDeleted))
      : [],
    keptAnnotationIds.length > 0
      ? db.relAnnotationOpenings
          .where("hostAnnotationId")
          .anyOf(keptAnnotationIds)
          .toArray()
          .then((rows) => rows.filter(notDeleted))
      : [],
    keptAnnotationIds.length > 0
      ? db.relAnnotationMappingCategory
          .where("annotationId")
          .anyOf(keptAnnotationIds)
          .toArray()
          .then((rows) => rows.filter(notDeleted))
      : [],
    // Painted mesh parts hosted by the kept annotations (copied below only
    // when their painting template is copied too).
    getLiveMeshPaintsByHostIds(keptAnnotationIds),
    Promise.all(
      Object.entries(entityIdsByTable).map(async ([table, ids]) => ({
        table,
        rows: (await db.table(table).bulkGet([...ids])).filter(notDeleted),
      }))
    ),
  ]);

  // id maps (upfront so intra-batch references can be remapped)

  const newScopeId = nanoid();
  const buildIdMap = (records) => {
    const map = {};
    records.forEach((r) => (map[r.id] = nanoid()));
    return map;
  };
  const listingIdMap = buildIdMap(listingsToCopy);
  const templateIdMap = buildIdMap(templatesToCopy);
  const layerIdMap = buildIdMap(layersToCopy);
  const annotationIdMap = buildIdMap(keptAnnotations);
  const pointIdMap = buildIdMap(sourcePoints);
  const entityIdMap = {};
  entityGroups.forEach((g) =>
    g.rows.forEach((e) => (entityIdMap[e.id] = nanoid()))
  );

  // remap in memory

  // A duplicate is the duplicator's own private copy.
  const newScope = {
    ...prepareCopy(scope, createdBy),
    id: newScopeId,
    name: name.trim(),
    createdBy,
    createdByTrigram,
    isPublic: false,
    // the copy is not linked to the source's Krnet project
    notesApp: null,
  };

  const newListings = listingsToCopy.map((l) => {
    const copy = {
      ...prepareCopy(l, createdBy),
      id: listingIdMap[l.id],
      scopeId: newScopeId,
    };
    // Krnet link is per listing: dropped on the copy (config kept)
    delete copy.idMaster;
    delete copy.remoteSource;
    if (l.notesApp)
      copy.notesApp = copyNotesAppConfig(l.notesApp, listingIdMap);
    // located business-objects listing: template libraries follow the
    // copied annotation listings (a library left behind is dropped)
    if (Array.isArray(l.locationTemplateListingIds))
      copy.locationTemplateListingIds = l.locationTemplateListingIds
        .map((id) => listingIdMap[id])
        .filter(Boolean);
    return copy;
  });

  const newTemplates = templatesToCopy.map((t) => ({
    ...prepareCopy(t, createdBy),
    id: templateIdMap[t.id],
    listingId: listingIdMap[t.listingId],
    // SYSTEM template (Features/systems): follows the copy of its system
    // listing.
    ...(t.systemListingId
      ? {
          systemListingId:
            listingIdMap[t.systemListingId] ?? t.systemListingId,
        }
      : {}),
    // COMPONENT template (Features/annotationComponents): follows the copies
    // of the templates it generates.
    ...remapComponentTemplateRefs(t, templateIdMap),
  }));

  const newLayers = layersToCopy.map((l) => ({
    ...prepareCopy(l, createdBy),
    id: layerIdMap[l.id],
    scopeId: newScopeId,
  }));

  const newPoints = sourcePoints.map((p) => ({
    ...prepareCopy(p, createdBy),
    id: pointIdMap[p.id],
    // The copy lives entirely in the new scope: never carry the source
    // point's scopeId (a clear/restore of the SOURCE scope would otherwise
    // hard-delete the duplicated geometry). The creating hook can't stamp it
    // here — this runs under withSystemWrite.
    scopeId: newScopeId,
    listingId: listingIdMap[p.listingId] ?? p.listingId,
  }));

  const newEntityGroups = entityGroups.map((g) => ({
    table: g.table,
    rows: g.rows.map((e) => ({
      ...prepareCopy(e, createdBy),
      id: entityIdMap[e.id],
      listingId: listingIdMap[e.listingId] ?? e.listingId,
    })),
  }));

  // Blocks (Features/blocks): the block rows follow the copy; their blocks
  // base maps are project-shared like every base map (origin.baseMapId kept).
  const blockIdMap = buildIdMap(sourceBlocks);
  const newBlocks = sourceBlocks.map((b) => ({
    ...prepareCopy(b, createdBy),
    id: blockIdMap[b.id],
    scopeId: newScopeId,
  }));
  // Reference points (Features/referencePoints): world coordinates, nothing
  // to remap but the ids.
  const referencePointIdMap = buildIdMap(sourceReferencePoints);
  const newReferencePoints = sourceReferencePoints.map((p) => ({
    ...prepareCopy(p, createdBy),
    id: referencePointIdMap[p.id],
    scopeId: newScopeId,
  }));
  // Anchor networks (Features/anchorNetworks): base maps are project-shared
  // (baseMapId kept) and the connections are read from the coordinates.
  const anchorNetworkIdMap = buildIdMap(sourceAnchorNetworks);
  const newAnchorNetworks = sourceAnchorNetworks.map((n) => ({
    ...prepareCopy(n, createdBy),
    id: anchorNetworkIdMap[n.id],
    scopeId: newScopeId,
  }));
  // Annotation groups (Features/annotationGroups): the copies keep their
  // order (orderIndex) and their annotations follow them.
  const annotationGroupIdMap = buildIdMap(sourceAnnotationGroups);
  const newAnnotationGroups = sourceAnnotationGroups.map((g) => ({
    ...prepareCopy(g, createdBy),
    id: annotationGroupIdMap[g.id],
    scopeId: newScopeId,
  }));
  // BLOCK templates follow the copy of their block.
  newTemplates.forEach((t) => {
    if (t.blockId) t.blockId = blockIdMap[t.blockId] ?? t.blockId;
  });

  const newAnnotations = keptAnnotations.map((a) => {
    const newAnn = {
      ...prepareCopy(a, createdBy),
      id: annotationIdMap[a.id],
      ...(isScopeBoundAnnotationInScope(a, scope.id)
        ? { listingId: null, scopeId: newScopeId }
        : { listingId: listingIdMap[a.listingId] }),
      annotationTemplateId: a.annotationTemplateId
        ? (templateIdMap[a.annotationTemplateId] ?? a.annotationTemplateId)
        : a.annotationTemplateId,
      entityId: a.entityId
        ? (entityIdMap[a.entityId] ?? a.entityId)
        : a.entityId,
      // dangling / unchecked layer falls back to "Calque 0"
      layerId: a.layerId ? (layerIdMap[a.layerId] ?? null) : null,
    };
    if (a.annotationGroupId)
      newAnn.annotationGroupId =
        annotationGroupIdMap[a.annotationGroupId] ?? null;
    if (a.blockId) newAnn.blockId = blockIdMap[a.blockId] ?? null;
    if (a.instanceOfBlockId)
      newAnn.instanceOfBlockId =
        blockIdMap[a.instanceOfBlockId] ?? a.instanceOfBlockId;
    // System instances (Features/systems): source -> SYSTEM template,
    // generated annotation -> source annotation / source template.
    if (a.systemTemplateId)
      newAnn.systemTemplateId =
        templateIdMap[a.systemTemplateId] ?? a.systemTemplateId;
    if (a.systemSourceTemplateId)
      newAnn.systemSourceTemplateId =
        templateIdMap[a.systemSourceTemplateId] ?? a.systemSourceTemplateId;
    if (a.systemSourceAnnotationId)
      newAnn.systemSourceAnnotationId =
        annotationIdMap[a.systemSourceAnnotationId] ??
        a.systemSourceAnnotationId;
    // Components (Features/annotationComponents): child -> source
    // annotation / template, source -> per-template enabled map.
    Object.assign(
      newAnn,
      remapComponentAnnotationRefs(a, { templateIdMap, annotationIdMap })
    );
    remapPointIds(newAnn, pointIdMap);
    remapAnnotationIds(newAnn, annotationIdMap);
    return newAnn;
  });

  // rels: only when both endpoints are in the copied set
  const newMeshRels = meshRels
    .filter(
      (r) =>
        annotationIdMap[r.parentAnnotationId] &&
        annotationIdMap[r.meshCellAnnotationId]
    )
    .map((r) => ({
      ...prepareCopy(r, createdBy),
      id: nanoid(),
      parentAnnotationId: annotationIdMap[r.parentAnnotationId],
      meshCellAnnotationId: annotationIdMap[r.meshCellAnnotationId],
    }));

  const newSubtractionRels = subtractionRels
    .filter(
      (r) =>
        annotationIdMap[r.sourceAnnotationId] &&
        annotationIdMap[r.targetAnnotationId]
    )
    .map((r) => ({
      ...prepareCopy(r, createdBy),
      id: nanoid(),
      sourceAnnotationId: annotationIdMap[r.sourceAnnotationId],
      targetAnnotationId: annotationIdMap[r.targetAnnotationId],
    }));

  // Opening rels: remap both annotation ids AND the anchor point ids (the
  // anchor payload references db.points rows of the host contour).
  const newOpeningRels = openingRels
    .filter(
      (r) =>
        annotationIdMap[r.hostAnnotationId] &&
        annotationIdMap[r.openingAnnotationId]
    )
    .map((r) => ({
      ...prepareCopy(r, createdBy),
      id: nanoid(),
      hostAnnotationId: annotationIdMap[r.hostAnnotationId],
      openingAnnotationId: annotationIdMap[r.openingAnnotationId],
      hostSegmentStartPointId:
        pointIdMap[r.hostSegmentStartPointId] ?? r.hostSegmentStartPointId,
      hostSegmentEndPointId:
        pointIdMap[r.hostSegmentEndPointId] ?? r.hostSegmentEndPointId,
      hostArcControlPointId: r.hostArcControlPointId
        ? (pointIdMap[r.hostArcControlPointId] ?? r.hostArcControlPointId)
        : null,
      carve: r.carve
        ? {
            ...r.carve,
            ...(Array.isArray(r.carve.notchPointIds) && {
              notchPointIds: r.carve.notchPointIds.map(
                (pid) => pointIdMap[pid] ?? pid
              ),
            }),
          }
        : r.carve,
    }));

  // Painted mesh parts: built inside the write transaction (their syncedAt
  // must follow the host copies' audit stamp) — only the source hosts here.
  const sourceHostById = {};
  keptAnnotations.forEach((a) => (sourceHostById[a.id] = a));

  const newMappingRels = mappingRels
    .filter((r) => annotationIdMap[r.annotationId])
    .map((r) => ({
      ...prepareCopy(r, createdBy),
      id: nanoid(),
      annotationId: annotationIdMap[r.annotationId],
    }));

  const newBaseMapViews = baseMapViewsToCopy.map((v) => ({
    ...prepareCopy(v, createdBy),
    id: nanoid(),
    scopeId: newScopeId,
  }));

  const newDimensions3d = sourceDimensions3d.map((d) => ({
    ...prepareCopy(d, createdBy),
    id: nanoid(),
    scopeId: newScopeId,
  }));

  // The copies share the main-file blob (same fileName): useDeleteResource
  // only drops the db.files row when no live resource references it.
  const newResources = sourceScopeResources.map((r) => ({
    ...prepareCopy(r, createdBy),
    id: nanoid(),
    scopeId: newScopeId,
  }));

  // Module/tool activation follows the duplicate (id = scopeId convention).
  const newScopeConfig = sourceScopeConfig
    ? {
        ...prepareCopy(sourceScopeConfig, createdBy),
        id: newScopeId,
        scopeId: newScopeId,
        projectId: scope.projectId,
      }
    : null;

  // write: single transaction. withSystemWrite mutes per-record
  // notifyLocalChange, withoutUndo skips undo entries; one commit = one
  // liveQuery refresh.

  const entityTables = [...new Set(newEntityGroups.map((g) => g.table))].map(
    (t) => db.table(t)
  );

  await withSystemWrite(() =>
    withoutUndo(() =>
      db.transaction(
        "rw",
        [
          db.scopes,
          db.listings,
          db.annotationTemplates,
          db.layers,
          ...entityTables,
          db.points,
          db.annotations,
          db.relAnnotationMeshCells,
          db.relAnnotationSubtractions,
          db.relAnnotationOpenings,
          db.relAnnotationMappingCategory,
          db.meshPaints,
          db.blocks,
          db.referencePoints,
          db.annotationGroups,
          db.anchorNetworks,
          db.baseMapViews,
          db.dimensions3d,
          db.scopeConfigs,
          db.resources,
        ],
        async () => {
          await db.scopes.add(newScope);
          if (newListings.length > 0) await db.listings.bulkAdd(newListings);
          if (newTemplates.length > 0)
            await db.annotationTemplates.bulkAdd(newTemplates);
          if (newLayers.length > 0) await db.layers.bulkAdd(newLayers);
          for (const g of newEntityGroups) {
            if (g.rows.length > 0) await db.table(g.table).bulkAdd(g.rows);
          }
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
            rows: meshPaints,
            annotationIdMap,
            templateIdMap,
            listingIdMap,
            sourceHostById,
            scopeId: newScopeId,
            syncedAt: new Date().toISOString(),
          });
          if (newMeshPaints.length > 0)
            await db.meshPaints.bulkAdd(newMeshPaints);
          if (newBlocks.length > 0) await db.blocks.bulkAdd(newBlocks);
          if (newReferencePoints.length > 0)
            await db.referencePoints.bulkAdd(newReferencePoints);
          if (newAnnotationGroups.length > 0)
            await db.annotationGroups.bulkAdd(newAnnotationGroups);
          if (newAnchorNetworks.length > 0)
            await db.anchorNetworks.bulkAdd(newAnchorNetworks);
          if (newBaseMapViews.length > 0)
            await db.baseMapViews.bulkAdd(newBaseMapViews);
          if (newDimensions3d.length > 0)
            await db.dimensions3d.bulkAdd(newDimensions3d);
          if (newScopeConfig) await db.scopeConfigs.add(newScopeConfig);
          if (newResources.length > 0) await db.resources.bulkAdd(newResources);
        }
      )
    )
  );

  return {
    newScopeId,
    firstListingId: newListings[0]?.id ?? null,
  };
}
