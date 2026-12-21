import { nanoid } from "@reduxjs/toolkit";

import resolveTypesonCyclicRefs from "Features/krtoFile/utils/resolveTypesonCyclicRefs";
import { SEGMENT_FLAG_FIELDS } from "Features/annotations/utils/segmentFlags";
import { VECTOR_IMPORT_PROVENANCE_KEYS } from "Features/vectorImport/utils/vectorImportSource";

/**
 * Rewrites every primary key and foreign-key reference in a parsed
 * dexie-export JSON so the data imports as an INDEPENDENT copy: no id
 * collisions under `overwriteValues: true`, and every audited record re-owned
 * by the importing user so the ownership guard (App/db/ownership) lets them
 * edit it.
 *
 * Mutates `jsonData.data.data[].rows` in place. Pure (no DB / store access):
 * the caller resolves the importing user and owns all I/O.
 *
 * Primary keys differ per table: most key on `id`; `files` keys on `fileName`
 * (regenerated, extension preserved); `zonings` keys on `listingId` (remapped
 * via the listings id map). Rows keyed by `path` (syncFiles) carry no `id` and
 * are not remapped here — callers that must avoid collisions should drop them.
 *
 * @param {object} jsonData - parsed dexie export; jsonData.data.data = [{tableName, rows}]
 * @param {object} opts
 * @param {string} opts.importingUserIdMaster - written onto createdByUserIdMaster
 * @param {object} [opts.overrideIds] - fixed id targets, e.g.
 *        { projects: { [oldId]: newProjectId }, scopes: { [oldId]: newScopeId } }
 * @returns {{ idMap: object, fileNameMap: object, newProjectId: (string|null), newScopeId: (string|null) }}
 */
export default function remapDexieExportIds(jsonData, opts) {
  const { importingUserIdMaster, overrideIds = {} } = opts || {};
  const tables = jsonData?.data?.data || [];

  // Simple FK field -> target id-map table (references a known fixed table).
  const SIMPLE_FK = {
    // relsScopeListing: the source scope is another scope of the project —
    // an unknown id passes through unchanged (its scope is not in the zip).
    sourceScopeId: "scopes",
    baseMapId: "baseMaps",
    dxfBaseMapId: "baseMaps",
    svgBaseMapId: "baseMaps",
    // Photo <-> flattened baseMap pairing (photoPlans feature).
    flattenedBaseMapId: "baseMaps",
    sourcePhotoBaseMapId: "baseMaps",
    // DETAIL annotation -> detail baseMap link.
    detailBaseMapId: "baseMaps",
    // BASE_MAP_LINK section mark -> target vertical baseMap, and its clone ->
    // source mark.
    linkedBaseMapId: "baseMaps",
    sourceLinkAnnotationId: "annotations",
    // REVOLUTION_AXIS_PLACEMENT -> its plan axis.
    revolutionAxisId: "annotations",
    // Annotation -> offset zone of its base map (Features/offsetZones).
    offsetZoneId: "annotations",
    povId: "povs",
    listingId: "listings",
    annotationTemplateId: "annotationTemplates",
    layerId: "layers",
    // Annotation -> its group (Features/annotationGroups).
    annotationGroupId: "annotationGroups",
    mapId: "maps",
    portfolioPageId: "portfolioPages",
    zoningId: "listings", // zonings is keyed by listingId
    relListingId: "listings",
    annotationId: "annotations",
    // zones v2 (flat rows): zone tree + per-zone template refs. Legacy
    // relsZoneEntity.zoneId (blob zonesTree ids, never rows of db.zones)
    // falls through remapId unchanged — the blob ids are not remapped either.
    zoneId: "zones",
    parentId: "zones",
    templateId: "annotationTemplates",
    sourceAnnotationId: "annotations",
    targetAnnotationId: "annotations",
    // Systems (Features/systems): SYSTEM template -> system listing, source
    // annotation -> SYSTEM template that armed it, generated annotation ->
    // its source annotation / source template.
    systemListingId: "listings",
    systemTemplateId: "annotationTemplates",
    systemSourceAnnotationId: "annotations",
    systemSourceTemplateId: "annotationTemplates",
    // Components (Features/annotationComponents): child annotation -> its
    // source annotation / the template it was generated from.
    componentSourceAnnotationId: "annotations",
    componentElementKey: "annotationTemplates",
    parentAnnotationId: "annotations",
    meshCellAnnotationId: "annotations",
    // Painted mesh parts (meshPaints) -> host annotation; also the host /
    // opening ends of relAnnotationOpenings (shipped by the project export).
    hostAnnotationId: "annotations",
    openingAnnotationId: "annotations",
    businessObjectId: "businessObjects",
    // relsBusinessObjectResource -> highlighted PDF resource.
    resourceId: "resources",
    // Work packages + time planning (PLANNING listings); tasks' global layer.
    workPackageId: "workPackages",
    // relsPhaseAnnotation: the phases are business objects.
    phaseId: "businessObjects",
    globalLayerId: "globalLayers",
    planningId: "plannings",
    planningResourceId: "planningResources",
    // Blocks (Features/blocks): member annotation -> its block, instance
    // annotation -> the block it renders.
    blockId: "blocks",
    instanceOfBlockId: "blocks",
  };

  // Per-table FK target overrides: a field name shared across tables but
  // pointing at a DIFFERENT table there (businessObjects.parentId is a
  // business-object ref, not a zone ref).
  const TABLE_FK_OVERRIDES = {
    businessObjects: { parentId: "businessObjects" },
  };

  // 1. Build id maps + file-name map ----------------------------------------
  const idMap = {};
  const fileNameMap = {};

  for (const t of tables) {
    const tableName = t.tableName;
    if (!t.rows) continue;

    if (tableName === "files") {
      for (const row of t.rows) {
        if (row.fileName) {
          const ext = row.fileName.includes(".")
            ? row.fileName.slice(row.fileName.lastIndexOf("."))
            : "";
          fileNameMap[row.fileName] = `${nanoid()}${ext}`;
        }
      }
      continue;
    }

    if (!idMap[tableName]) idMap[tableName] = {};
    for (const row of t.rows) {
      if (!row.id) continue; // zonings (PK listingId) / syncFiles (PK path)
      idMap[tableName][row.id] = overrideIds?.[tableName]?.[row.id] ?? nanoid();
    }
  }

  // Lookups derived from the listings table.
  const listingsTable = tables.find((t) => t.tableName === "listings");
  const listingTableByOldId = {}; // oldListingId -> entity table name
  const listingKeyToTable = {}; // listing.key -> entity table name
  if (listingsTable?.rows) {
    for (const row of listingsTable.rows) {
      if (row.id && row.table) listingTableByOldId[row.id] = row.table;
      if (row.key && row.table) listingKeyToTable[row.key] = row.table;
    }
  }

  const remapId = (table, id) =>
    id && idMap[table]?.[id] ? idMap[table][id] : id;

  // Remap an annotation.points[] / cut.points[] ref: rewrite the point id and
  // DROP any legacy inline x/y (db.points is the source of truth — see
  // docs/annotations/POINTS_STORAGE.md; stale inline values win at read time).
  const remapPointRef = (p) => {
    const ref = { id: remapId("points", p?.id) };
    if (p?.type) ref.type = p.type;
    return ref;
  };

  // 2. Rewrite rows ----------------------------------------------------------
  for (const t of tables) {
    const tableName = t.tableName;
    if (!t.rows) continue;

    for (const row of t.rows) {
      // Materialize Typeson cyclic references ("#" in `$types`) before any
      // rewrite: the point remap below assumes every points[] element is a
      // { id } object and would otherwise turn a "#points.N" ref string into
      // { id: undefined } while leaving the stale "#" marker, crashing the
      // import-time revive with "value.slice is not a function".
      resolveTypesonCyclicRefs(row);

      // Re-own audited records (leave non-audited rows untouched).
      if ("createdByUserIdMaster" in row || "updatedByUserIdMaster" in row) {
        row.createdByUserIdMaster = importingUserIdMaster;
        delete row.updatedByUserIdMaster;
      }

      // Capture OLD refs needed to resolve dynamic entity tables before rewrite.
      const oldListingId = row.listingId;
      const oldRelListingId = row.relListingId;

      // Primary key.
      if (tableName === "files") {
        // fileName rewritten via rewriteFileNamesInObject below.
      } else if (tableName === "zonings") {
        if (row.listingId) row.listingId = remapId("listings", row.listingId);
      } else if (idMap[tableName]?.[row.id]) {
        row.id = idMap[tableName][row.id];
      }

      // projectId / scopeId (generic, through the override-seeded maps).
      if ("projectId" in row)
        row.projectId = remapId("projects", row.projectId);
      if ("scopeId" in row) row.scopeId = remapId("scopes", row.scopeId);

      // scopeConfigs: deterministic PK = scope id (createScopeConfig), not
      // the fresh nanoid the generic pass assigned above.
      if (tableName === "scopeConfigs" && row.scopeId) row.id = row.scopeId;

      // Simple FK columns.
      for (const [field, defaultTarget] of Object.entries(SIMPLE_FK)) {
        if (tableName === "zonings" && field === "listingId") continue; // handled as PK
        const targetTable =
          TABLE_FK_OVERRIDES[tableName]?.[field] ?? defaultTarget;
        if (field in row && row[field]) {
          row[field] = remapId(targetTable, row[field]);
        }
      }

      // Entity-id columns that reference a dynamic entity table.
      if (tableName === "annotations" && row.entityId) {
        const table =
          row.listingTable || listingTableByOldId[oldListingId] || null;
        if (table) row.entityId = remapId(table, row.entityId);
      }
      if (tableName === "markers" && row.targetEntityId) {
        const table = listingTableByOldId[oldListingId] || null;
        if (table) row.targetEntityId = remapId(table, row.targetEntityId);
      }
      if (tableName === "relsZoneEntity") {
        if (row.entityId) {
          const table = listingTableByOldId[oldListingId] || null;
          if (table) row.entityId = remapId(table, row.entityId);
        }
        if (row.relId) {
          const table = listingTableByOldId[oldRelListingId] || null;
          if (table) row.relId = remapId(table, row.relId);
        }
      }
      if (tableName === "relationsEntities") {
        const table = listingTableByOldId[oldListingId] || null;
        if (table) {
          if (row.sourceEntityId)
            row.sourceEntityId = remapId(table, row.sourceEntityId);
          if (row.targetEntityId)
            row.targetEntityId = remapId(table, row.targetEntityId);
        }
      }
      if (tableName === "entitiesProps" && row.targetEntityId) {
        const table = listingKeyToTable[row.targetListingKey] || null;
        if (table) row.targetEntityId = remapId(table, row.targetEntityId);
      }
      if (tableName === "files" && row.entityId) {
        // Probe every id map: files.entityId may reference a basemap or entity.
        for (const mapTable of Object.keys(idMap)) {
          if (idMap[mapTable][row.entityId]) {
            row.entityId = idMap[mapTable][row.entityId];
            break;
          }
        }
      }

      // Scope settings (nested listing-id array: per-scope disabled baseMap
      // listings — see useDisabledBaseMapListingIds).
      if (
        tableName === "scopes" &&
        Array.isArray(row.baseMapsSettings?.disabledListingIds)
      ) {
        row.baseMapsSettings = {
          ...row.baseMapsSettings,
          disabledListingIds: row.baseMapsSettings.disabledListingIds.map(
            (id) => remapId("listings", id)
          ),
        };
      }

      // Located business-objects listings: template libraries (annotation
      // listing ids — see getLocationTemplateListingIds; unknown ids are
      // dropped at read time).
      if (
        tableName === "listings" &&
        Array.isArray(row.locationTemplateListingIds)
      ) {
        row.locationTemplateListingIds = row.locationTemplateListingIds.map(
          (id) => remapId("listings", id)
        );
      }

      // Removed template-driven profile shape (EXTRUSION_PROFILE, see db
      // version 43): an old export may still carry it — drop it so the row
      // builds as a plain line.
      if (
        tableName === "annotations" &&
        row.shape3D?.key === "EXTRUSION_PROFILE"
      ) {
        delete row.shape3D;
        delete row.extrusionOrientation;
      }

      // REVOLUTION shape3D: nested ref to the plan axis annotation.
      if (tableName === "annotations" && row.shape3D?.axisAnnotationId) {
        row.shape3D = {
          ...row.shape3D,
          axisAnnotationId: remapId(
            "annotations",
            row.shape3D.axisAnnotationId
          ),
        };
      }

      // Path array (« Calepinage » of a POLYLINE): the source's template ref
      // and the generated elements' source ref.
      if (tableName === "annotations" && row.pathArray?.annotationTemplateId) {
        row.pathArray = {
          ...row.pathArray,
          annotationTemplateId: remapId(
            "annotationTemplates",
            row.pathArray.annotationTemplateId
          ),
        };
      }
      // Template-level path array default: same template ref.
      if (
        tableName === "annotationTemplates" &&
        row.pathArray?.annotationTemplateId
      ) {
        row.pathArray = {
          ...row.pathArray,
          annotationTemplateId: remapId(
            "annotationTemplates",
            row.pathArray.annotationTemplateId
          ),
        };
      }
      // 2D brush « Partie »: templates of the only hosts a template may paint.
      if (
        tableName === "annotationTemplates" &&
        Array.isArray(row.brushHostTemplateIds)
      ) {
        row.brushHostTemplateIds = row.brushHostTemplateIds.map((id) =>
          remapId("annotationTemplates", id)
        );
      }
      // Component template: the templates it generates. Component source:
      // its per-template enabled map (keyed by template id).
      if (
        tableName === "annotationTemplates" &&
        Array.isArray(row.componentItems)
      ) {
        row.componentItems = row.componentItems.map((item) =>
          item?.annotationTemplateId
            ? {
                ...item,
                annotationTemplateId: remapId(
                  "annotationTemplates",
                  item.annotationTemplateId
                ),
              }
            : item
        );
      }
      if (tableName === "annotations" && row.componentItemsEnabled) {
        row.componentItemsEnabled = Object.fromEntries(
          Object.entries(row.componentItemsEnabled).map(([id, enabled]) => [
            remapId("annotationTemplates", id),
            enabled,
          ])
        );
      }
      if (tableName === "annotations" && row.pathArraySourceAnnotationId) {
        row.pathArraySourceAnnotationId = remapId(
          "annotations",
          row.pathArraySourceAnnotationId
        );
      }

      // Mesh cell provenance (nested refs, informational only).
      if (tableName === "meshes3d" && row.sourceInfo) {
        if (row.sourceInfo.annotationId)
          row.sourceInfo.annotationId = remapId(
            "annotations",
            row.sourceInfo.annotationId
          );
        if (row.sourceInfo.baseMapId)
          row.sourceInfo.baseMapId = remapId(
            "baseMaps",
            row.sourceInfo.baseMapId
          );
      }

      // Block origin (nested ref to its origin blocks base map).
      if (tableName === "blocks" && row.origin?.baseMapId) {
        row.origin = {
          ...row.origin,
          baseMapId: remapId("baseMaps", row.origin.baseMapId),
        };
      }

      // PhotoPlan calibration inputs (nested plan-baseMap ref; baseMapId /
      // annotationId / listingId are covered by SIMPLE_FK above).
      if (tableName === "photoPlans" && row.calibrationInputs?.planBaseMapId) {
        row.calibrationInputs.planBaseMapId = remapId(
          "baseMaps",
          row.calibrationInputs.planBaseMapId
        );
      }

      // Work packages: the covered tasks are an array of business-object ids
      // (SIMPLE_FK only remaps scalar columns).
      if (tableName === "workPackages" && Array.isArray(row.workStationIds)) {
        row.workStationIds = row.workStationIds.map((id) =>
          remapId("businessObjects", id)
        );
      }

      // Business objects: custom quantity formulas per annotation template
      // (nested template refs, null = annotations without template).
      if (tableName === "businessObjects" && Array.isArray(row.qtyFormulas)) {
        row.qtyFormulas = row.qtyFormulas.map((item) => ({
          ...item,
          annotationTemplateId: remapId(
            "annotationTemplates",
            item?.annotationTemplateId
          ),
        }));
      }
      // Business objects: 3D display per annotation template (solo).
      if (
        tableName === "businessObjects" &&
        Array.isArray(row.templateViews3d)
      ) {
        row.templateViews3d = row.templateViews3d.map((item) => ({
          ...item,
          annotationTemplateId: remapId(
            "annotationTemplates",
            item?.annotationTemplateId
          ),
        }));
      }
      // Business objects: whole-template links ("Lien par gabarit").
      if (
        tableName === "businessObjects" &&
        Array.isArray(row.linkedTemplateIds)
      ) {
        row.linkedTemplateIds = row.linkedTemplateIds.map((id) =>
          remapId("annotationTemplates", id)
        );
      }
      // Business objects: annotations excluded from the template links.
      if (
        tableName === "businessObjects" &&
        Array.isArray(row.excludedAnnotationIds)
      ) {
        row.excludedAnnotationIds = row.excludedAnnotationIds.map((id) =>
          remapId("annotations", id)
        );
      }

      // AI sessions (Features/aiSessions): nested template / listing refs of
      // the trace (what was asked for, what was drawn).
      if (tableName === "aiSessions") {
        if (Array.isArray(row.request?.templateIds)) {
          row.request = {
            ...row.request,
            templateIds: row.request.templateIds.map((id) =>
              remapId("annotationTemplates", id)
            ),
          };
        }
        if (Array.isArray(row.detectedTemplates)) {
          row.detectedTemplates = row.detectedTemplates.map((item) => ({
            ...item,
            listingId: remapId("listings", item?.listingId),
            annotationTemplateId: remapId(
              "annotationTemplates",
              item?.annotationTemplateId
            ),
          }));
        }
      }

      // layerId may point at a GLOBAL layer (scope in layersMode "GLOBAL"):
      // the SIMPLE_FK pass above targets db.layers and falls through for an
      // unknown id, so a still-old id known to globalLayers is remapped here.
      if (row.layerId && idMap.globalLayers?.[row.layerId]) {
        row.layerId = idMap.globalLayers[row.layerId];
      }
      // Vector import provenance (DXF, SVG): same shape under each key.
      if (tableName === "baseMaps") {
        for (const key of VECTOR_IMPORT_PROVENANCE_KEYS) {
          const provenance = row[key];
          if (!provenance) continue;
          provenance.listingId = remapId("listings", provenance.listingId);
          provenance.annotationsVersionId = remapId(
            "baseMapVersions",
            provenance.annotationsVersionId
          );
          provenance.referenceVersionId = remapId(
            "baseMapVersions",
            provenance.referenceVersionId
          );
          provenance.layers = (provenance.layers ?? []).map((layer) => ({
            ...layer,
            layerId:
              idMap.globalLayers?.[layer.layerId] ??
              remapId("layers", layer.layerId),
          }));
        }
      }

      // POV view metadata (nested baseMap / version / template refs used to
      // restore the saved view).
      // Comments carry the same metadata nested under `viewContext`, plus
      // their own extras (hidden listings, 2D base maps) and location.
      const viewHolder =
        tableName === "povs"
          ? row
          : tableName === "comments"
            ? row.viewContext
            : null;
      if (tableName === "comments") {
        if (row.location?.baseMapId) {
          row.location = {
            ...row.location,
            baseMapId: remapId("baseMaps", row.location.baseMapId),
          };
        }
        // drawing action blocks point to an annotation template + its
        // listing, procedure action blocks to a listing
        if (Array.isArray(row.blocks)) {
          row.blocks = row.blocks.map((block) =>
            block?.type === "PROCEDURE_ACTION"
              ? {
                  ...block,
                  listingId: block.listingId
                    ? remapId("listings", block.listingId)
                    : block.listingId,
                }
              : block
          );
          row.blocks = row.blocks.map((block) =>
            block?.type === "DRAW_ACTION"
              ? {
                  ...block,
                  annotationTemplateId: block.annotationTemplateId
                    ? remapId("annotationTemplates", block.annotationTemplateId)
                    : block.annotationTemplateId,
                  listingId: block.listingId
                    ? remapId("listings", block.listingId)
                    : block.listingId,
                }
              : block
          );
          // templates list blocks point to annotation templates
          row.blocks = row.blocks.map((block) =>
            block?.type === "TEMPLATES_LIST" &&
            Array.isArray(block.annotationTemplateIds)
              ? {
                  ...block,
                  annotationTemplateIds: block.annotationTemplateIds.map((id) =>
                    remapId("annotationTemplates", id)
                  ),
                }
              : block
          );
        }
        const extras = row.viewContext?.extras;
        if (extras) {
          const remapList = (key, table) => {
            if (Array.isArray(extras[key]))
              extras[key] = extras[key].map((id) => remapId(table, id));
          };
          remapList("hiddenListingsIds", "listings");
          remapList("visibleBaseMapIdsIn2d", "baseMaps");
          remapList("annotationsBaseMapIdsIn2d", "baseMaps");
        }
      }
      if (viewHolder) {
        if (Array.isArray(viewHolder.hiddenAnnotationTemplateIds)) {
          viewHolder.hiddenAnnotationTemplateIds =
            viewHolder.hiddenAnnotationTemplateIds.map((id) =>
              remapId("annotationTemplates", id)
            );
        }
        if (Array.isArray(viewHolder.visibleAnnotationTemplateIds)) {
          viewHolder.visibleAnnotationTemplateIds =
            viewHolder.visibleAnnotationTemplateIds.map((id) =>
              remapId("annotationTemplates", id)
            );
        }
        if (viewHolder.baseMaps) {
          const b = viewHolder.baseMaps;
          if (b.mainBaseMapId)
            b.mainBaseMapId = remapId("baseMaps", b.mainBaseMapId);
          if (Array.isArray(b.visibleBaseMapIdsIn3d)) {
            b.visibleBaseMapIdsIn3d = b.visibleBaseMapIdsIn3d.map((id) =>
              remapId("baseMaps", id)
            );
          }
          if (Array.isArray(b.visibleBaseMapIds)) {
            b.visibleBaseMapIds = b.visibleBaseMapIds.map((id) =>
              remapId("baseMaps", id)
            );
          }
          if (b.activeVersionIdByBaseMapId) {
            b.activeVersionIdByBaseMapId = Object.fromEntries(
              Object.entries(b.activeVersionIdByBaseMapId).map(
                ([baseMapId, versionId]) => [
                  remapId("baseMaps", baseMapId),
                  remapId("baseMapVersions", versionId),
                ]
              )
            );
          }
        }
      }

      // Annotation point refs (points[] and cuts[*].points[]), plus the
      // segment-flag start-point-id arrays which reference the same point
      // ids (root + per cut — see segmentFlags.js).
      if (tableName === "annotations") {
        const remapFlagPointIds = (holder) => {
          for (const { idField } of SEGMENT_FLAG_FIELDS) {
            if (Array.isArray(holder?.[idField]))
              holder[idField] = holder[idField].map((id) =>
                remapId("points", id)
              );
          }
        };
        if (Array.isArray(row.points)) {
          row.points = row.points.map(remapPointRef);
        }
        // Single-point types (MARKER / POINT / DETAIL) store their point as a
        // singular `point` ref, not in points[].
        if (row.point?.id) {
          row.point = remapPointRef(row.point);
        }
        remapFlagPointIds(row);
        if (Array.isArray(row.cuts)) {
          row.cuts = row.cuts.map((cut) => {
            const next = {
              ...cut,
              points: Array.isArray(cut?.points)
                ? cut.points.map(remapPointRef)
                : cut?.points,
            };
            remapFlagPointIds(next);
            return next;
          });
        }
        // DETAIL folio: nested resource ref (folio.thumbnail is a dataURL,
        // nothing else to remap).
        if (row.folio?.resourceId) {
          row.folio.resourceId = remapId("resources", row.folio.resourceId);
        }
      }

      // FOLIO_PAGE portfolio pages carry the same nested folio resource ref,
      // plus the detail baseMap whose annotations are overlaid on the page.
      if (tableName === "portfolioPages" && row.folio) {
        if (row.folio.resourceId) {
          row.folio.resourceId = remapId("resources", row.folio.resourceId);
        }
        if (row.folio.detailBaseMapId) {
          row.folio.detailBaseMapId = remapId(
            "baseMaps",
            row.folio.detailBaseMapId
          );
        }
      }

      // Detail baseMaps: nested resource ref in createdFrom. pdfFileName is
      // deliberately left untouched — it is the stable cross-import dedup
      // key used to re-resolve the resource after re-import.
      if (tableName === "baseMaps" && row.createdFrom?.resourceId) {
        row.createdFrom.resourceId = remapId(
          "resources",
          row.createdFrom.resourceId
        );
      }
      // PDF-derived base maps: the version holding the PDF render (the one
      // "Régénérer depuis le PDF" replaces).
      if (tableName === "baseMaps" && row.createdFrom?.versionId) {
        row.createdFrom.versionId = remapId(
          "baseMapVersions",
          row.createdFrom.versionId
        );
      }

      // Embedded fileName refs (baseMap.image.fileName, version.image.fileName,
      // entity file blobs) + the files-row own fileName.
      rewriteFileNamesInObject(row, fileNameMap);
    }
  }

  const originalProjectId = Object.keys(overrideIds?.projects || {})[0] || null;
  const originalScopeId = Object.keys(overrideIds?.scopes || {})[0] || null;

  return {
    idMap,
    fileNameMap,
    newProjectId: originalProjectId
      ? overrideIds.projects[originalProjectId]
      : null,
    newScopeId: originalScopeId ? overrideIds.scopes[originalScopeId] : null,
  };
}

// Deep-rewrite every `fileName` string reference found in an object graph.
function rewriteFileNamesInObject(obj, fileNameMap, seen = new WeakSet()) {
  if (!obj || typeof obj !== "object") return;
  if (seen.has(obj)) return;
  seen.add(obj);
  if (Array.isArray(obj)) {
    for (const item of obj) rewriteFileNamesInObject(item, fileNameMap, seen);
    return;
  }
  if (obj.fileName && fileNameMap[obj.fileName]) {
    obj.fileName = fileNameMap[obj.fileName];
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === "fileArrayBuffer") continue;
    if (v && typeof v === "object")
      rewriteFileNamesInObject(v, fileNameMap, seen);
  }
}
