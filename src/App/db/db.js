import Dexie from "dexie";
import "dexie-export-import";
import { nanoid } from "@reduxjs/toolkit";

import store from "App/store";
import {
  UNDO_TABLES,
  onUndoRedoApplied,
  pushUndo,
  registerUndoHooks,
} from "./undoManager";
import {
  canEditRecord,
  isScopeEditor,
  isScopeReadOnlyForUser,
  LinkedListingReadOnlyError,
  NoScopeSelectedError,
  OwnershipError,
  ReadOnlyScopeError,
} from "./ownership";
import getUserIdMaster from "Features/auth/utils/getUserIdMaster";
import getSelectScopeRequiredMessage from "Features/scopes/utils/getSelectScopeRequiredMessage";
import getLinkedListingReadOnlyMessage from "Features/listings/utils/getLinkedListingReadOnlyMessage";
import getUserTrigram from "Features/auth/utils/getUserTrigram";
import { notifyLocalChange } from "Features/remoteScopeConfigurations/services/localChangeTracker";
import syncMeshPaintsAfterUndoService from "Features/meshPaint/services/syncMeshPaintsAfterUndoService";
import { notifyAnnotationPointsWritten } from "Features/annotations/services/coincidentPointsWatcher";

function getCurrentUserIdMaster() {
  const state = store.getState();
  const id = getUserIdMaster(state.auth.userProfile);
  return id != null ? String(id) : "anonymous";
}

// --- OWNERSHIP GUARD BYPASS ---
// When active, the ownership guard and the `updatedByUserIdMaster` auto-stamp
// are skipped. Used by legitimate inter-user flows (Krto/scope import, remote
// sync) that write records owned by other users, and by parent-authorized
// cascade deletes.
let _skipOwnershipGuard = false;

// Whether the current write is a system write (see withSystemWrite): lets
// table hooks registered elsewhere skip the imports / syncs / cascades.
export function isSystemWrite() {
  return _skipOwnershipGuard;
}

export function withSystemWrite(fn) {
  const previous = _skipOwnershipGuard;
  _skipOwnershipGuard = true;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      _skipOwnershipGuard = previous;
    });
}

const db = new Dexie("appDB");

db.version(12).stores({
  orgaData: "key", // {key,data,dataStructure,file}
  projects: "id,clientRef,__importTag",

  projectFiles: "id",

  scopes: "id,projectId", // {id,name,projectId}
  baseMaps: "id,listingId,projectId",
  baseMapViews: "id,scopeId,baseMapId",
  baseMapTransforms: "id", // {id, description, prompt}
  blueprints: "id,projectId,scopeId,listingId",

  listings: "id,key,uniqueByProject,projectId,scopeId",
  entities: "id,projectId,listingId,[listingId+createdBy]",

  maps: "id,projectId,listingId,[listingId+createdBy]",

  zonings: "listingId", // {listingId,zonesTree}
  materials: "id,projectId,listingId,[listingId+createdBy]",

  relsZoneEntity: "id,projectId,listingId,zoneId,entityId", // {id,projectId,zoningId,zoneId,listingId,entityId,relListingId,relId}
  entitiesProps:
    "id,[listingKey+targetEntityId],listingKey,targetListingKey,targetEntityId", // entityProps = {id,tarketListingKey,targetEntityId,props}

  legends: "id,listingId",
  markers: "id,mapId,listingId,targetEntityId", // marker = {id,mapId,x,y,listingId,targetEntityId,createdBy,createdAt,updatedAt}

  points: "id,projectId,listingId,baseMapId",

  annotations: "id,projectId,baseMapId,listingId,entityId,annotationTemplateId", // annotation = {id,mapId,listingId,entityId,...}
  annotationTemplates: "id,projectId,listingId,code,label", // annotationTemplate = {id,listingId,label} code = listingKey+MARKER+...

  files: "fileName,projectId,listingId,entityId", // {fileName (=id), srcFileName, projectId, listingId, entityId, fileMime,fileType} fileType: "IMAGE", "VIDEO",...

  relationsEntities: "id,listingId,sourceEntityId,targetEntityId,relationType",
  reports: "id,listingId", // {id,listingId}
  syncFiles: "path,scopeId", // {path,updatedAt,updatedAtRemote,syncAt,syncFileType,scopeId,table,config,pathToItemTemplate} // updatedAt = local updates when one table is updated.// syncFileType: "PROJECT", "SCOPE", "LISTING","ENTITY", "FILE" => related to syncConfig.
});

db.version(13).stores({
  portfolios: "id,scopeId,projectId",
  portfolioPages: "id,portfolioId,scopeId,projectId",
  portfolioBaseMapContainers: "id,portfolioPageId,scopeId,projectId",
});

db.version(14).stores({
  portfolios: null,
  portfolioPages: "id,listingId,scopeId,projectId",
});

db.version(15).stores({
  entityModels: "id, projectId, key",
});

db.version(16).stores({
  // {id, annotationId, nomenclatureKey, categoryKey, projectId}
  relAnnotationMappingCategory:
    "id, annotationId, projectId, [nomenclatureKey+categoryKey]",
});

db.version(17).stores({});

db.version(18).stores({
  baseMapVersions: "id,baseMapId,projectId,listingId",
});

db.version(19).stores({
  layers: "id,baseMapId,projectId",
});

db.version(20).stores({
  layers: "id,baseMapId,projectId,scopeId",
});

db.version(21).stores({
  // {id, projectId, sourceAnnotationId, targetAnnotationId}
  // Directional subtraction relation: sourceAnnotation - targetAnnotation
  // (3D boolean + quantity impact). Soft-deleted when either annotation is deleted.
  relAnnotationSubtractions:
    "id, projectId, sourceAnnotationId, targetAnnotationId",
});

db.version(22).stores({
  // {id, projectId, parentAnnotationId, meshCellAnnotationId}
  // Mesh relation: links a parent annotation to a mesh cell annotation it was
  // subdivided into ("maillage"). Soft-deleted when either annotation is deleted.
  relAnnotationMeshCells:
    "id, projectId, parentAnnotationId, meshCellAnnotationId",
});

db.version(23).stores({
  // {id, projectId, scopeId, a:{x,y,z}, b:{x,y,z}, length}
  // LEGACY — no longer read/written: 3D cotes are now standard COTE
  // annotations (drawn via a template + commitDrawnCoteService). The table
  // stays in the schema to avoid a version bump; old records are dead.
  dimensions3d: "id,projectId,scopeId,[projectId+scopeId]",
});

db.version(24).stores({
  // {id, projectId, scopeId, number, label, color, surface, faces, sourceInfo}
  // 3D mesh cell ("maille"): a first-class 3D-only object made of one or
  // several planar face loops (faces: [{contour:[{x,y,z}], holes, normal}]) in
  // three.js world coordinates. `surface` (m²) caches the sum of face areas.
  // `number` is allocated at creation and never reused (numbering includes
  // soft-deleted rows); display label = label ?? prefix + number.
  meshes3d: "id,projectId,scopeId,[projectId+scopeId]",
});

db.version(25).stores({
  // {id, projectId, scopeId, sortIndex, description, createdBy:{idMaster,trigram},
  //  image:{fileName}, rawImage:{fileName}|null,
  //  transformedImage:{fileName}|null, viewerMode,
  //  aspectRatio, legendOverlay, whiteBackground, border,
  //  title:{visible,fontSize}, showLogo, viewCreatedAt,
  //  hiddenAnnotationTemplateIds, visibleAnnotationTemplateIds, baseMaps,
  //  camera2d, camera3d}
  // Point of view ("POV"): a saved framed view of the 2D map or 3D scene.
  // `image` references a db.files row (PNG <= 200 KB). `rawImage` is the
  // optional full-resolution capture (written by the capture tool's "Point de
  // vue" export mode, used for HD downloads); it is deliberately EXCLUDED from
  // the Krto/scope export — see createKrtoZip — and regenerated on demand from
  // the POV module. The metadata fields
  // (viewerMode, aspectRatio, baseMaps + active versions + visibleBaseMapIds,
  // visible/hidden templates, camera2d footprint in baseMap image px /
  // camera3d pose + frameFraction) allow reproducing the same framed view on
  // any screen size. Ordered by fractional `sortIndex`. Soft-deleted via
  // middleware.
  // The view is a FROZEN snapshot: `viewCreatedAt` (regenerated on every
  // capture, incl. "update the view") gates the annotations at restore time
  // (povSlice.viewFreeze) and `visibleAnnotationTemplateIds` is a whitelist —
  // templates created after the capture are hidden too.
  povs: "id,projectId,scopeId,[projectId+scopeId]",
});

db.version(26).stores({
  // {id, projectId, hostAnnotationId, openingAnnotationId,
  //  hostSegmentStartPointId, hostSegmentEndPointId, hostArcControlPointId,
  //  hostDistanceM, carve}
  // Opening relation: links a host wall annotation to an opening annotation
  // glued on one of its segments. The opening center is anchored at a FIXED
  // distance (meters) from the reference vertex hostSegmentStartPointId.
  // `carve` records how the host was carved at commit:
  //   { mode: "CONTOUR", notchPointIds } | { mode: "CUT", cutId } | { mode: "NONE" }
  // Soft-deleted when either annotation is deleted.
  relAnnotationOpenings: "id, projectId, hostAnnotationId, openingAnnotationId",
});

db.version(27).stores({
  // {id, listingId (ZONING listing), parentId|null, label, color,
  //  sortIndex (fractional index among siblings), scopeId, projectId}
  // Flat zone rows (zonings v2) — one row per zone of a ZONING listing tree.
  // The legacy `zonings` blob table (one row per listing) stays untouched.
  zones: "id,listingId,projectId,scopeId,parentId",
  // {id, projectId, annotationId, zoneId, listingId (zoning listingId), scopeId}
  // Links ANY annotation to a zone. Invariant: at most ONE live rel per
  // (annotationId, listingId) — enforced by addZoneToAnnotationService
  // (associating to another zone of the same zoning replaces the old rel).
  relsZoneAnnotation: "id,projectId,annotationId,zoneId,listingId",
});

db.version(28).stores({
  // {userIdMaster (string), trigram, firstName, lastName, updatedAt}
  // idMaster ⇔ trigram directory. The current user is upserted before every
  // Krto zip export (createKrtoZip) and the whole table ships in the zip, so
  // readers can resolve the private-scope owner label (bottom-bar banner)
  // offline from scope.createdByUserIdMaster.
  // NOT audited / soft-deleted / undoable on purpose: plain reference rows,
  // writable even while a foreign private scope is selected, and the PK is
  // `userIdMaster` (not `id`) so remapDexieExportIds leaves rows untouched
  // on the duplicate-import path.
  usersDirectory: "userIdMaster",
});

db.version(29).stores({
  // {id, projectId, name (file name with extension), fileName (db.files key of
  //  the main file), fileSize, fileMime, fileType ("PDF"|"IMAGE"|"DWG"|...),
  //  thumbnail (base64 dataURL | null), createdBy: {idMaster, trigram}}
  // Project resource: a file (PDF, DWG, image…) attached to the PROJECT and
  // managed from the right-panel "Ressources" tool. The main file lives in
  // db.files WITHOUT listingId, so the Krto files filter excludes it from the
  // scope export by construction (like POV rawImage) — only the metadata row
  // (inline thumbnail included) ships in the zip; after an import the user
  // re-attaches the file locally from the resource detail panel.
  resources: "id,projectId",
});

db.version(30).stores({
  // {id, projectId, listingId (PHOTO album listing, project-level, NO
  //  scopeId — shared across scopes like baseMaps listings), baseMapId,
  //  name, point: {x,y}|null (normalized [0..1] vs baseMap.image.imageSize,
  //  INLINE on purpose: a db.points row would be dropped by the Krto points
  //  filter — collectReferencedPointIds only scans annotations — and purged
  //  as an orphan), directionDeg (camera heading, atan2(-dy,dx) in the
  //  y-down px frame, same convention as REVOLUTION_AXIS), fovDeg, radiusM,
  //  image: {fileName, imageSize, thumbnail (base64 dataURL), fileUpdatedAt},
  //  createdBy: {idMaster, trigram}}
  // Photo localized on a base map as a camera pose (point + view cone).
  // The full-size image lives in db.files WITH the album listingId so it
  // ships in the Krto zip; the inline thumbnail feeds the grid and the map
  // hover tooltip. point == null → uploaded but not localized yet.
  // Rendered in the 2D editor via useAnnotationsV2 as read-only
  // pseudo-annotations of type "PHOTO" (id prefixed "photo::").
  photos: "id,projectId,listingId,baseMapId",
});

db.version(31).stores({
  // {id, projectId, scopeId, listingId (source polygon's listing),
  //  baseMapId (the PHOTO baseMap), annotationId (source POLYGON on the photo),
  //  name, orientation ("HORIZONTAL"|"VERTICAL" — real-world plane orientation),
  //  calibrationInputs: null | { uSegments, vSegments, photoTargets, planTargets,
  //    planBaseMapId, refColor, refHeight, focalPxOverride, knownCote } (all
  //    coords normalized 0..1 — source of truth, re-editable),
  //  calibration: null | { ok, errorCode?, H:[9], Hinv:[9] (normalized-photo in,
  //    meters out), imageSize (bake-time aspect guard), pose {origin,uDir,vDir,
  //    normal}, horizonLine, diagnostics, computedAt } (cached output of
  //    computePhotoPlanCalibration — cheap to recompute from inputs)}
  // One row per planar region ("plan photo") of a photo baseMap.
  photoPlans: "id,projectId,baseMapId,annotationId,listingId",
  // Version-collision healing: the photoPlans branch temporarily claimed
  // version 29 for this table while main used 29/30 for resources/photos.
  // A local db that upgraded through THAT v29 skipped main's `resources`
  // declaration — redeclaring it here (same schema, no-op when present)
  // converges every upgrade path.
  resources: "id,projectId",
});

db.version(32).stores({
  // {id (== scopeId at creation — deterministic so two devices upsert the
  //  SAME row and the Krto merge newest-wins applies per-row; a duplicated
  //  scope gets a fresh id, reads always go through the scopeId index),
  //  scopeId, projectId,
  //  disabledModuleKeys: [moduleKey] (hidden from the left band),
  //  knownModuleKeys: [moduleKey] (configurable keys known at write time —
  //  a module added later follows the org default, scopeConfigSelectors),
  //  moduleOrder: [moduleKey] (left-band order, full list),
  //  moduleLabelsByKey / moduleIconKeysByKey: {moduleKey: label | iconKey},
  //  disabledToolKeys: [toolKey] (root-disabled: gone in every module),
  //  knownToolKeys: [toolKey] (opt-in tools known at write time — an
  //  opt-in tool the row does not know stays off, scopeConfigSelectors),
  //  disabledToolKeysByModule: {moduleKey: [toolKey]},
  //  toolOrder: [toolKey] (right-band order, full list)}
  // One row per scope by convention. Collaborative configuration of the
  // left-band modules and right-band tools: AUDITED (timestamps feed the
  // Krto merge) and OWNERSHIP-EXEMPT; the app writes it exclusively through
  // withSystemWrite (useScopeConfigActions) so ANY user — including a
  // visitor on a foreign private scope — can toggle it. NOT soft-deleted.
  scopeConfigs: "id,scopeId,projectId",
});

db.version(33).stores({
  // {id, listingId (BUSINESS_OBJECT listing), parentId|null, label, color,
  //  code? (article number, free text), description?,
  //  sortIndex (fractional index among siblings),
  //  unit (free text — "m²", "ens"...; the quantity rollup rule is deduced
  //  from it; legacy keys "U"|"L"|"S" read as u / ml / m²),
  //  refQty? (reference quantity of the source document),
  //  hoursRatio? (number|null — PLANNING tasks: hours per `unit`),
  //  hoursRatioMode? ("RATIO"|"CADENCE" — display mode of hoursRatio,
  //  cadence = 1 / ratio),
  //  scopeId, projectId}
  // Business objects ("Ouvrages", tasks...) of a listing, organized as a
  // tree.
  businessObjects: "id,listingId,projectId,scopeId,parentId",
  // {id, projectId, scopeId, annotationId, businessObjectId,
  //  listingId (the business-objects listingId),
  //  isMain?, baseMapId? — MAIN annotation of a "located" object on that
  //  base map (drawn by "Localiser" with one of the listing's OWN
  //  annotationTemplates, flagged isBusinessObjectAnnotation); its
  //  displayed label = the object's label.}
  // N-N: several annotations per object AND several objects per annotation.
  // Invariants (service-enforced): at most ONE live rel per
  // (annotationId, businessObjectId) pair; at most one live isMain rel per
  // (businessObjectId, baseMapId) and per annotationId. isMain is a boolean
  // (not indexable) — filtered in memory after an indexed lookup.
  relsBusinessObjectAnnotation:
    "id,projectId,annotationId,businessObjectId,listingId",
});

db.version(34).stores({
  // Work zones ("tâches localisées") of a PLANNING business-objects listing:
  // {id, listingId (the PLANNING listing), projectId, scopeId, label, color,
  //  sortIndex (fractional index), workStationIds: [businessObjectId] —
  //  tasks ("postes de travail") of the same listing whose hoursRatio ×
  //  zone quantity gives the zone's hours budget (dangling ids ignored at
  //  read time), computedAt? (last "Calculer les heures")}
  // The zone's delimitation polygons and its computed intersection copies
  // are db.annotations rows of the same listing flagged isWorkZoneAnnotation
  // / isWorkZoneComputed + workZoneId (booleans not indexable: filtered in
  // memory after the listingId lookup).
  workZones: "id,listingId,projectId,scopeId",
  // Time planning of a PLANNING listing (one per listing in v1):
  // {id, listingId, projectId, scopeId, label, timeAxisMode
  //  ("CALENDAR"|"STEPS"), stepHours (4..8), hoursPerDay (8),
  //  startDate ("YYYY-MM-DD", CALENDAR), currentStep (STEPS "now" cursor),
  //  sortIndex}
  plannings: "id,listingId,projectId,scopeId",
  // Rows of a planning (free "resources": "Compagnon 1"...):
  // {id, planningId, listingId, projectId, scopeId, label, sortIndex}
  planningResources: "id,planningId,listingId,projectId,scopeId",
  // Blocks: one resource on one work zone during `steps` consecutive steps
  // from `startStep` (0-based from the planning start). Consumed hours =
  // steps × planning.stepHours.
  // {id, planningId, planningResourceId, workZoneId, listingId, projectId,
  //  scopeId, startStep, steps}
  planningSlots:
    "id,planningId,planningResourceId,workZoneId,listingId,projectId,scopeId",
});

db.version(35).stores({
  // Global layers (scopeConfigs.layersMode "GLOBAL"): same rows as db.layers
  // WITHOUT baseMapId — one list shared by every base map of the scope.
  // annotation.layerId points at db.layers or db.globalLayers depending on
  // the scope's layers mode (see Features/layers/utils/layersMode.js).
  // {id, projectId, scopeId, name, orderIndex}
  globalLayers: "id,projectId,scopeId",
  // Work packages ("lots") of a PLANNING business-objects listing: a set of
  // linked annotations (relsWorkPackageAnnotation), scheduled in time by the
  // planning. workStationIds = the tasks the package covers (EMPTY = every
  // task of the listing); a task only counts the linked annotations whose
  // layerId matches its globalLayerId (null = every annotation). Replaces
  // the v34 workZones (delimitation + computed copies), migrated at runtime
  // by migrateWorkZonesToWorkPackagesService.
  // {id, listingId, projectId, scopeId, label, color, workStationIds,
  //  sortIndex}
  workPackages: "id,listingId,projectId,scopeId",
  // {id, projectId, scopeId, annotationId, workPackageId, listingId}
  // Invariant (service-enforced): at most ONE live rel per (annotationId,
  // listingId) — the work packages of a listing partition the drawing;
  // linking an annotation to another package of the listing replaces it.
  relsWorkPackageAnnotation:
    "id,projectId,annotationId,workPackageId,listingId",
  // Blocks now target a work package (workZoneId rows are migrated).
  planningSlots:
    "id,planningId,planningResourceId,workPackageId,listingId,projectId,scopeId",
  // workZones (v34) stays declared: legacy rows read by the migration, then
  // hard-deleted.
});

db.version(36).stores({
  // relayJobId: set on rows created by a live job of the ChatGPT relay
  // (Features/assistantRelay) so an undo can find them.
  annotations:
    "id,projectId,baseMapId,listingId,entityId,annotationTemplateId,relayJobId",
  annotationTemplates: "id,projectId,listingId,code,label,relayJobId",
});

db.version(37).stores({
  // Resource scope ("périmètre"): visibility = "GLOBAL" | "PROJECT" | "SCOPE"
  // (+ scopeId when SCOPE) drives what the RESOURCES panel lists; legacy
  // rows without the field behave as PROJECT. sourceKey (content hash +
  // page number) dedups the single-page PDFs extracted for base maps
  // (kind = "PDF_PAGE", see Features/resources/services/
  // ensurePdfPageResourcesService): two base maps cut from the same page of
  // the same PDF share one resource.
  resources: "id,projectId,scopeId,sourceKey",
});

db.version(38).stores({
  annotationBatchReceipts: "jobId,createdAt",
});

db.version(39).stores({
  // Listings LINKED into a scope from another scope of the same project
  // ("Depuis un autre Krto"): {id, projectId, scopeId (the HOST scope that
  // displays the listing), listingId, sourceScopeId (== listing.scopeId at
  // link time — paternity never moves: the listing keeps its own scopeId)}.
  // Invariant (service-enforced): at most ONE live rel per
  // (scopeId, listingId); a listing is never linked into its own scope.
  // Linked listings are READ-ONLY in the host (db guard
  // assertNotLinkedListingContent + UI guards); their content ships only in
  // the SOURCE scope's Krto zip — the host zip carries the rel rows alone, so
  // a link whose source scope / listing is not loaded locally is simply
  // invisible (filtered at read time by getLinkedListingIdsForScope).
  relsScopeListing: "id,projectId,scopeId,listingId,sourceScopeId",
});

db.version(40).stores({
  // Highlighted zones of a PDF "document" resource (resource.isDocument)
  // linked to a business object. One row = the link AND its zone (a
  // highlight never exists without its business object):
  // {id, projectId, scopeId, listingId (the business-objects listingId),
  //  businessObjectId, resourceId,
  //  resourceName (fallback when the resource id changed after a re-import),
  //  pageNumber (page IN the resource, 1-based),
  //  rects: [{x, y, width, height}] — normalized [0..1], top-left origin,
  //  in the frame of the page at its INTRINSIC rotation (viewer delta = 0),
  //  text (the highlighted quote)}
  // The same passage linked to two objects = two rows. The PDF file itself
  // never ships in the Krto zip (only these rows + the resource metadata).
  relsBusinessObjectResource:
    "id,projectId,scopeId,listingId,businessObjectId,resourceId",
});

db.version(41).stores({
  // Heavy data of the scan base maps (« Scène 3D », 3D scans), converted at
  // import into GPU-ready pieces (see docs/baseMaps/SCENE_3D_BASE_MAPS.md).
  // LOCAL ONLY: the table is skipped by every db.export (Krto zip, project
  // export, base map share) — a save never reads these rows. Not audited,
  // no soft delete, no undo: rows are hard-deleted with their base map.
  //   GEOMETRY row: {id, sceneId, projectId, kind, atlasIndex, chunkIndex,
  //     positions (Uint16 xyz, quantized on the scan bbox), uvs (Uint16 |
  //     Float32 | null), index (Uint16), boundsMin, boundsMax (normalized),
  //     vertexCount, triangleCount}
  //   TEXTURE row: {id, sceneId, projectId, kind, atlasIndex, format: "BC1",
  //     width, height, mipmaps: [{data, width, height}]}
  scene3dAssets: "id,sceneId,projectId",
});

db.version(42).stores({
  // Painted mesh parts (« Pinceau » of the 3D editor, Features/meshPaint):
  // one row = one facet SIDE or one edge of an annotation's 3D object linked
  // to the annotation template that painted it.
  // {id, projectId, scopeId, listingId (of the PAINTING template),
  //  annotationTemplateId (painting template), hostAnnotationId, baseMapId
  //  (the host's base map = frame of the geometry),
  //  partType: "FACE" | "EDGE",
  //  geometry: FACE {polygons: [{contour, holes}], normal: [x, y, z]}
  //          | EDGE {points: [p0, p1]}
  //    points [nx, ny, z]: x, y normalized like db.points, z in meters,
  //    absolute in the base-map-local frame (see meshPaintFrame.js); the FACE
  //    normal is in local meters and points TOWARD the painted side,
  //  paintedAt (ISO, user actions only — conflict arbitration),
  //  sync: {state: "OK" | "ORPHAN", geomHash, syncedAt, provisional?}}
  // Re-sync writes are derived writes (tx.derivedWrite): no audit stamp, no
  // local-change notification, no undo entry.
  // Base-map-frame coordinate holder (like db.points / mesh3d): any service
  // re-framing a base map (regenerateBaseMapFromPdfPageService) must remap it.
  meshPaints:
    "id,projectId,scopeId,listingId,annotationTemplateId,hostAnnotationId,baseMapId",
});

// v43 — schema unchanged. Data migration: the template-driven profile shape
// (`shape3D = { key: "EXTRUSION_PROFILE", profileTemplateId }`, with its
// `extrusionOrientation` side flag) was removed from the app — profiles are
// now inline profile lines (`annotation.profileLines`, « Ajouter un profil »).
// Rows still carrying it would hit the unknown-shape fallback on every 3D
// build; drop the fields so they build as plain lines. Derived write: no
// audit stamp, no local-change notification, no undo entry.
// System write: the upgrade runs while the database opens, before any scope
// is selected and on rows of every user / scope. Without the bypass the
// annotation guards (no-scope, read-only scope, ownership) throw from the
// updating hook, the upgrade aborts and the database never opens. The flag is
// toggled synchronously (not through withSystemWrite) to stay inside the
// upgrade transaction.
db.version(43)
  .stores({})
  .upgrade((tx) => {
    tx.derivedWrite = true;
    const previous = _skipOwnershipGuard;
    _skipOwnershipGuard = true;
    return tx
      .table("annotations")
      .toCollection()
      .modify((row) => {
        if (row?.shape3D?.key === "EXTRUSION_PROFILE") delete row.shape3D;
        if (row && "extrusionOrientation" in row)
          delete row.extrusionOrientation;
      })
      .finally(() => {
        _skipOwnershipGuard = previous;
      });
  });

// v44 — blocks (Features/blocks): a named group of annotations defined once
// and instantiated many times (AutoCAD-like block).
//   BLOCK row: {id, projectId, scopeId, label,
//     origin: {baseMapId, x, y, z}} — insertion point of the block: x, y
//     normalized like db.points on the origin BLOCKS base map
//     (baseMap.isBlocksBaseMap, listingId null), z in meters.
//   MEMBER annotations live on blocks base maps and carry `blockId`.
//   INSTANCE annotations (type "BLOCK_INSTANCE") live on regular base maps
//     and carry `instanceOfBlockId` + a zero-size anchor `bbox` (its center =
//     the insertion point), `rotation`, `offsetZ`. They never copy geometry:
//     they render the members of the block.
db.version(44).stores({
  blocks: "id,projectId,scopeId",
  annotations:
    "id,projectId,baseMapId,listingId,entityId,annotationTemplateId,relayJobId,blockId,instanceOfBlockId",
});

// v45 — comments (Features/comments): free comments guiding the reading of a
// shared Krto. A comment belongs to a COMMENT listing (scope-bound).
//   COMMENT row: {id, projectId, scopeId, listingId, title, sortIndex,
//     (the displayed number is the rank in the sortIndex order, not stored)
//     blocks: [{id, type: "TEXT", markdown} | {id, type: "IMAGE", fileName,
//       imageSize, caption} | {id, type: "LINK", url, label} |
//       {id, type: "YOUTUBE", url, videoId} | {id, type: "DRAW_ACTION",
//       annotationTemplateId, listingId, toolKey, label} |
//       {id, type: "PROCEDURE_ACTION", listingId, procedureKey} |
//       {id, type: "TEMPLATES_LIST", annotationTemplateIds}],
//     location: null | {baseMapId, point: {x, y} | null,
//       worldPosition: {x, y, z} | null} — point INLINE, normalized [0..1] on
//       the base map image (never a db.points row: the Krto points filter
//       only keeps points referenced by annotations),
//     viewContext} — view snapshot restored when the comment is opened (POV
//       view metadata + extras, see snapshotCommentViewContextService).
//   Image files live in db.files with the comment listingId.
db.version(45).stores({
  comments: "id,projectId,listingId,scopeId",
});

// Orthophotos (Features/orthophotos): the unit orthophotos of an
// orthomosaic base map (baseMap.isOrthophoto).
//   {id, projectId, listingId (the BASE MAP's listing), baseMapId,
//    name ("P01"), fractionalIndex,
//    station: {x, y} — camera station, INLINE and normalized [0..1] on the
//      base map reference image (never a db.points row: the Krto points
//      filter only keeps points referenced by annotations),
//    corners: [tl, tr, br, bl] — the 4 corners of the rectified image on
//      the base map, normalized [0..1] like the station,
//    orthoImage: {fileName, imageSize, thumbnail, fileUpdatedAt} — the
//      rectified ("unit orthophoto") image,
//    sourceImage: same shape — the original photo,
//    isExcluded: true when unchecked in the tool — kept, but out of the
//      hover highlight and of the Prompt IA zip,
//    capture: {session, photo} — optional, the sensor readings of the shot
//      (iPhone capture session json, utils/captureSession)}
//   A row with a sourceImage only (orthoImage / station / corners null) is a
//   photo waiting to be rectified (« Ajouter des photos » of the tool).
//   LOCAL to the device: neither the rows nor their image files (db.files,
//   with the base map listingId) ship in the Krto zip, which only carries
//   the resulting image of the base map (createKrtoZip). They are saved
//   apart, in their own zip (orthophotosArchiveServices).
//   See docs/baseMaps/ORTHOPHOTOS.md.
db.version(46).stores({
  orthophotos: "id,projectId,baseMapId,listingId",
});

// v47 — Phasing (Features/phasing): the phases an annotation is present in.
// The phases are the business objects of a PHASING listing (ordered by their
// fractional sortIndex); `phaseId` is a businessObjects id.
// {id, projectId, scopeId, listingId, annotationId, phaseId,
//  type: "START" | "END" | "EXCLUDE"}
// Invariants per (annotationId, listingId), service-enforced: at most one
// START, at most one END, any number of EXCLUDE. No START = present from the
// first phase; no END = present up to the last one (the phases added later
// included). An annotation without any row is present in every phase.
// See Features/phasing/utils/resolveAnnotationPhaseIndexes.js.
db.version(47).stores({
  relsPhaseAnnotation: "id,projectId,scopeId,annotationId,phaseId,listingId",
});

// v48 — Reconstruction 3D (Features/reconstruction3d): the images a 3D
// reconstruction base map (baseMap.isReconstruction3d) is built from — the
// photos dropped in the tool, or the frames sampled from the dropped video.
//   {id, projectId, listingId (the BASE MAP's listing), baseMapId,
//    name ("F001"), index (order; frames of a video: by time),
//    timeS: time of the frame in the video, seconds (null for a photo),
//    image: {fileName, fileSize, imageSize, thumbnail, fileUpdatedAt},
//    pose: {position: [x, y, z], forward: [x, y, z], hfovDeg?} | null —
//      camera of the image, in the glTF frame of the reconstructed model
//      (Y up, the units of the GLB): NEVER world coordinates, so the path
//      follows the base map when it is moved, turned or rescaled. null
//      until the Prompt IA result is loaded (or when the AI left it out)}
//   LOCAL to the device, like the unit orthophotos: neither the rows nor
//   their image files ship in the Krto zip. The source video is a db.files
//   Blob without listing (baseMap.reconstruction3d.video.fileName).
//   See docs/baseMaps/RECONSTRUCTION_3D.md.
db.version(48).stores({
  reconstructionFrames: "id,projectId,baseMapId,listingId",
});

// v49 — AI sessions (Features/aiSessions): one row per AI session launched
// in a scope (today: "Détection auto" of a listing, run by the relay). The
// row is the persistent TRACE of the session — who launched it, on what,
// what it cost, what it drew; the conversation itself stays in memory
// (chatSlice).
//   {id, projectId, scopeId, listingId, listingName, baseMapId, baseMapName,
//    name ("<base map> • <listing>"), kind: "AUTO_DETECTION",
//    status: "RUNNING" | "DONE" | "FAILED" | "STOPPED", error,
//    level: {id, label, model} — the relay level picked at launch,
//    models: [string] — the models the relay actually used,
//    request: {description, templateIds, autonomous, autonomousDescription,
//      attachmentNames},
//    usage: {turns, calls, inputTokens, cachedTokens, outputTokens,
//      reasoningTokens},
//    cost: {micros, currency: "EUR", complete} — priced by the relay,
//    detectedTemplates: [{listingId, listingName, annotationTemplateId,
//      label, count, isNew}],
//    createdBy: {idMaster, trigram}, budgetSessionId (relay session id),
//    relayTurnId — the DETACHED relay turn carrying the session: the relay
//      keeps it running without the PWA, which re-attaches to it at the
//      next load (Features/aiSessions/hooks/useResumeAiSessions),
//    startedAt, endedAt (ISO)}
//   A RUNNING row without a live runner on the device (session of another
//   user, relay restarted meanwhile) is DISPLAYED as interrupted; nothing
//   is written for that.
//   Ships in the scope's Krto zip and in the project export.
//   See docs/aiSessions/AI_SESSIONS.md.
db.version(49).stores({
  aiSessions: "id,projectId,scopeId,listingId,[projectId+scopeId]",
});

// v50 — Reference points (Features/referencePoints, « Points de repère »).
//   referencePoints: {id, projectId, scopeId, name ("R1", "R2"…),
//    x, y, z}
//   A named point of the SCOPE (not of a base map), stored in absolute world
//   coordinates (Three.js frame, metres, Y up). Every editor shows it: the
//   3D scene at its position, the 2D editor of any base map at its orthogonal
//   projection on that base map's plane. Snappable in both editors.
//   Shared (anyone moves / renames / deletes them), soft-deleted, undoable.
//   Ships in the scope's Krto zip and in the project export.
//   See docs/referencePoints/README.md.
db.version(50).stores({
  referencePoints: "id,projectId,scopeId,[projectId+scopeId]",
});

// v51 — Annotation groups (Features/annotationGroups, « Groupes »).
//   annotationGroups: {id, projectId, scopeId, name, orderIndex}
//   A named group of the SCOPE, sorted by a fractional index (orderIndex).
//   An annotation belongs to at most one group (annotation.annotationGroupId,
//   not indexed; an id pointing at a deleted group reads as "no group").
//   A business object flagged splitByGroup breaks its quantities down per
//   group (computeBusinessObjectQties → qtiesByGroupIdByObjectId).
//   Shared (anyone renames / reorders / deletes them), soft-deleted.
//   Ships in the scope's Krto zip and in the project export.
db.version(51).stores({
  annotationGroups: "id,projectId,scopeId,[projectId+scopeId]",
});

// v52 — Anchor networks (Features/anchorNetworks, « Réseaux de points
//   d'ancrage »).
//   anchorNetworks: {id, projectId, scopeId, baseMapId, name ("Réseau 1"…),
//    points: [{id, x, y, anchored}]}
//   A chain of anchor points of the SCOPE drawn on ONE base map; x / y are
//   normalized to [0..1] vs the image size of the base map (like db.points).
//   Moving a point carries the points after it (rigid arm) and the
//   annotation vertices lying on the anchored points (`anchored !== false`).
//   Shared (anyone moves / deletes them), soft-deleted, undoable.
//   Ships in the scope's Krto zip and in the project export.
//   See docs/anchorNetworks/README.md.
db.version(52).stores({
  anchorNetworks: "id,projectId,scopeId,baseMapId,[projectId+scopeId]",
});

// --- AUDIT HOOKS ---

const AUDIT_TABLES = [
  "projects",
  "scopes",
  "listings",
  "entities",
  "maps",
  "baseMaps",
  "baseMapViews",
  "blueprints",
  "annotations",
  "annotationTemplates",
  "markers",
  "points",
  "zonings",
  "materials",
  "relsZoneEntity",
  "entitiesProps",
  "legends",
  "relationsEntities",
  "reports",
  "files",
  "baseMapTransforms",
  "portfolioPages",
  "portfolioBaseMapContainers",
  "entityModels",
  "baseMapVersions",
  "layers",
  "relAnnotationSubtractions",
  "relAnnotationMeshCells",
  "relAnnotationOpenings",
  "dimensions3d", // legacy — replaced by COTE annotations
  "meshes3d",
  "povs",
  "zones",
  "relsZoneAnnotation",
  "resources",
  "photos",
  "photoPlans",
  "orthophotos",
  "reconstructionFrames",
  "scopeConfigs",
  "businessObjects",
  "relsBusinessObjectAnnotation",
  "relsBusinessObjectResource",
  "globalLayers",
  "workPackages",
  "relsWorkPackageAnnotation",
  "relsPhaseAnnotation",
  "plannings",
  "planningResources",
  "planningSlots",
  "relsScopeListing",
  "meshPaints",
  "blocks",
  "comments",
  "aiSessions",
  "referencePoints",
  "annotationGroups",
  "anchorNetworks",
];

// Shared/collaborative tables exempt from the ownership guard: records here can
// be modified and deleted by anyone, not only their creator. Used for resources
// that are meant to be edited collectively (e.g. annotation templates).
const OWNERSHIP_EXEMPT_TABLES = new Set([
  "annotationTemplates",
  // BaseMaps are collaborative resources: anyone can rename, reorder,
  // move or delete them (and their versions), not only their creator.
  "baseMaps",
  "baseMapVersions",
  // POVs are a shared list: anyone can reorder, edit or delete them.
  "povs",
  // Zones are shared structure (anyone renames/reorders/recolors), and the
  // one-zone-per-zoning replace rule must be able to soft-delete rels
  // created by other users.
  "zones",
  "relsZoneAnnotation",
  // Photos are scope-shared collaborative rows (project-level albums),
  // editable by anyone like baseMaps and povs.
  "photos",
  // PhotoPlans are shared calibration resources: anyone can rename, re-orient
  // or recalibrate a plan photo, not only its creator.
  "photoPlans",
  // Orthophotos follow their base map: anyone manages them.
  "orthophotos",
  // Same for the images of a 3D reconstruction base map.
  "reconstructionFrames",
  // Module/tool activation is shared configuration: anyone edits it, not
  // only the scope creator.
  "scopeConfigs",
  // Business objects are shared structure (anyone renames/reorders/links),
  // and unlinking must be able to soft-delete rels created by other users.
  "businessObjects",
  "relsBusinessObjectAnnotation",
  "relsBusinessObjectResource",
  // Work packages and the time planning are shared structure too (anyone
  // edits packages, links, resources and blocks).
  "workPackages",
  "relsWorkPackageAnnotation",
  "relsPhaseAnnotation",
  "plannings",
  "planningResources",
  "planningSlots",
  // Scope ↔ listing links are shared structure: anyone can unlink a listing
  // from the host scope (the private-scope read-only guard still applies).
  "relsScopeListing",
  // Painted mesh parts: the one-template-per-part replace rule must be able to
  // soft-delete a paint made by another user.
  "meshPaints",
  // Blocks are shared structure: anyone renames a block or moves its origin.
  "blocks",
  // Comments are a shared guide: anyone reorders, edits or deletes them.
  "comments",
  // Reference points are shared landmarks: anyone moves or renames them.
  "referencePoints", // Annotation groups are shared structure: anyone renames / reorders them.
  "annotationGroups",
  "anchorNetworks",
]);

// --- READ-ONLY SCOPE GUARD ---
// A scope with `isPublic !== true` is read-only for everyone but its creator:
// ALL writes to scope-content tables are blocked while such a scope is
// selected — including creates, which the per-record ownership guard cannot
// catch (a visitor's own new records would pass it). The ownership exemption
// (collaborative tables) does NOT apply here: collaboration is only allowed
// inside public scopes. System writes (`withSystemWrite`: duplicate, Krto
// import, remote sync) bypass the guard.

// Scope-content tables = AUDIT_TABLES minus projects/scopes (the scope record
// itself stays per-record guarded so its creator can always edit it), plus
// relAnnotationMappingCategory (not audited, but scope content).
const READ_ONLY_BLOCKED_TABLES = new Set([
  ...AUDIT_TABLES.filter((t) => t !== "projects" && t !== "scopes"),
  "relAnnotationMappingCategory",
]);

// Returns the selected scope's id when it is read-only for the current user,
// else null. Synchronous read of the redux store (scopes are live-synced into
// state.scopes.scopesById by dexieSyncService). A freshly created scope not
// yet synced resolves to null → writable → correct (creator's own scope).
function getActiveReadOnlyScopeId() {
  const state = store.getState();
  const scopeId = state?.scopes?.selectedScopeId;
  const scope = scopeId ? state?.scopes?.scopesById?.[scopeId] : null;
  const profile = state.auth.userProfile;
  return isScopeReadOnlyForUser(scope, {
    userId: getUserIdMaster(profile),
    trigram: getUserTrigram(profile),
  })
    ? scopeId
    : null;
}

// Editor bypass: the current user was granted edit rights on the selected
// scope (scope.editorsTrigrams). Applies ONLY to scope-content tables
// (READ_ONLY_BLOCKED_TABLES): the scopes/projects records themselves stay
// per-record guarded — editors cannot rename the scope, toggle isPublic or
// edit editorsTrigrams. Mirrors assertNotReadOnlyScope's cross-scope
// exception: a record explicitly targeting ANOTHER scope is not covered.
// Fail-closed: before dexieSyncService fills scopesById, this returns false.
function isEditorBypassAllowed(tableName, record) {
  if (!READ_ONLY_BLOCKED_TABLES.has(tableName)) return false;
  const state = store.getState();
  const scopeId = state?.scopes?.selectedScopeId;
  if (!scopeId) return false;
  if (record?.scopeId && record.scopeId !== scopeId) return false;
  const scope = state?.scopes?.scopesById?.[scopeId];
  return isScopeEditor(scope, getUserTrigram(state?.auth?.userProfile));
}

function assertNotReadOnlyScope(tableName, obj) {
  if (_skipOwnershipGuard) return;
  if (!READ_ONLY_BLOCKED_TABLES.has(tableName)) return;
  const readOnlyScopeId = getActiveReadOnlyScopeId();
  if (!readOnlyScopeId) return;
  // Content explicitly targeting ANOTHER scope stays allowed (e.g. new-scope
  // creation while the read-only scope is still selected).
  if (obj?.scopeId && obj.scopeId !== readOnlyScopeId) return;
  throw new ReadOnlyScopeError();
}

// --- NO-SCOPE GUARD ---
// Annotations are scope content (scope derived via listing.scopeId): creating
// or modifying one while no scope is selected would land it nowhere. Base map
// annotations (BASE_MAP_DETAIL) and legacy scale segments belong to the base
// map, not to a scope. System writes (import / sync / cascade) bypass. Also
// covers soft deletes (a put through the updating hook) and undo/redo puts.
function assertScopeSelected(tableName, obj) {
  if (_skipOwnershipGuard) return;
  if (tableName !== "annotations") return;
  if (obj?.isBaseMapAnnotation || obj?.isScaleSegment) return;
  // Offset zones (Features/offsetZones) belong to their base map too.
  if (obj?.isOffsetZone) return;
  if (hasValidCurrentScope()) return;
  throw new NoScopeSelectedError(
    getSelectScopeRequiredMessage(store.getState()?.appConfig?.value)
  );
}

// --- LINKED LISTING GUARD ---
// A listing linked into the selected scope from another scope
// (db.relsScopeListing, "Depuis un autre Krto") is READ-ONLY there: its
// annotations are displayed for reference and edited from their own scope.
// Being linked into the selected scope implies listing.scopeId !== selected
// scope (the link service refuses self-links), so annotations of a foreign
// NON-linked listing (scope creation flows) are untouched. The linked map is
// precomputed by listingsSlice from the live-synced rel rows. Annotations
// only (v1): the template eye is per-scope local state (scopeVisibility
// slice, no row write), and point rows carry no reliable listingId. System
// writes bypass.
function assertNotLinkedListingContent(tableName, obj) {
  if (_skipOwnershipGuard) return;
  // meshPaints: listingId is the PAINTING template's listing — painting with a
  // template of a linked listing is refused (painting a linked HOST is fine).
  if (tableName !== "annotations" && tableName !== "meshPaints") return;
  if (obj?.isBaseMapAnnotation || obj?.isScaleSegment) return;
  const listingId = obj?.listingId;
  if (!listingId) return;
  const state = store.getState();
  const scopeId = state?.scopes?.selectedScopeId;
  if (!scopeId) return;
  const linked = state?.listings?.linkedListingSourceByScopeId?.[scopeId];
  if (!linked?.[listingId]) return;
  throw new LinkedListingReadOnlyError(
    getLinkedListingReadOnlyMessage(state?.appConfig?.value)
  );
}

AUDIT_TABLES.forEach((tableName) => {
  db[tableName].hook("creating", function (primKey, obj) {
    // Before notifyLocalChange so a read-only scope is never marked dirty.
    assertNotReadOnlyScope(tableName, obj);
    assertScopeSelected(tableName, obj);
    assertNotLinkedListingContent(tableName, obj);
    obj.createdAt = obj.createdAt || new Date().toISOString();
    obj.createdByUserIdMaster =
      obj.createdByUserIdMaster || getCurrentUserIdMaster();
    obj.updatedAt = obj.updatedAt || new Date().toISOString();
    // System writes (Krto import / remote sync) are not user-driven local edits,
    // so they must not trip the local-change tracker (would falsely mark the scope
    // dirty and fire per-record during bulk imports).
    if (!_skipOwnershipGuard) notifyLocalChange();
    // User write of an annotation ring: deferred coincident-points check
    // (error toast, see coincidentPointsWatcher).
    if (!_skipOwnershipGuard && tableName === "annotations") {
      notifyAnnotationPointsWritten(primKey ?? obj?.id);
    }
  });

  db[tableName].hook("updating", function (modifications, primKey, obj, tx) {
    assertNotReadOnlyScope(tableName, obj);
    assertScopeSelected(tableName, obj);
    assertNotLinkedListingContent(tableName, obj);
    // Derived write (meshPaint re-sync): a refresh computed from other rows,
    // not a user edit — no audit stamp (a background refresh must never win
    // a Krto "newest wins" merge over a user edit) and no dirty flag.
    if (tx?.derivedWrite) return modifications;
    if (!_skipOwnershipGuard) notifyLocalChange();
    if (
      !_skipOwnershipGuard &&
      tableName === "annotations" &&
      Object.keys(modifications).some(
        (key) => key.startsWith("points") || key.startsWith("cuts")
      )
    ) {
      notifyAnnotationPointsWritten(primKey);
    }

    if (_skipOwnershipGuard) {
      // System write (import / sync / authorized cascade): preserve incoming
      // values, no guard and no auto-stamp.
      if (!modifications.updatedAt) {
        return { ...modifications, updatedAt: new Date().toISOString() };
      }
      return modifications;
    }

    const currentUser = getCurrentUserIdMaster();
    if (
      !OWNERSHIP_EXEMPT_TABLES.has(tableName) &&
      !canEditRecord(obj, currentUser) &&
      !isEditorBypassAllowed(tableName, obj)
    ) {
      throw new OwnershipError();
    }

    const extra = {};
    if (!modifications.updatedAt) {
      extra.updatedAt = new Date().toISOString();
    }
    if (modifications.updatedByUserIdMaster === undefined) {
      // Stamp the modifier — also "reserves" a previously free record.
      extra.updatedByUserIdMaster = currentUser;
    }
    return Object.keys(extra).length > 0
      ? { ...modifications, ...extra }
      : modifications;
  });
});

// relAnnotationMappingCategory is scope content but not in AUDIT_TABLES (no
// audit stamping wanted) — give it dedicated read-only guard hooks.
db.relAnnotationMappingCategory.hook("creating", function (primKey, obj) {
  assertNotReadOnlyScope("relAnnotationMappingCategory", obj);
});
db.relAnnotationMappingCategory.hook(
  "updating",
  function (modifications, primKey, obj) {
    assertNotReadOnlyScope("relAnnotationMappingCategory", obj);
  }
);
db.relAnnotationMappingCategory.hook("deleting", function (primKey, obj) {
  assertNotReadOnlyScope("relAnnotationMappingCategory", obj);
});

// --- POINT SCOPE STAMP ---
// A point belongs to the scope it was created in. Its listingId is unreliable
// (historically omitted by paste/clone paths) and means nothing — scope
// filtering must read point.scopeId first, and only fall back to
// listing/baseMap heuristics for legacy rows (no migration: old points simply
// lack the field). Stamped centrally so every creation path (draw, cut, paste,
// clone, mesh, auto-annotations, ...) gets it, including future ones. System
// writes (Krto import / remote sync) are skipped so imported rows keep their
// incoming value — loadKrtoZip's transform / remapDexieExportIds already remap
// `scopeId` fields to the target scope.

function getCurrentScopeId() {
  return store.getState()?.scopes?.selectedScopeId ?? null;
}

// Whether the selected scope can receive content: an id is selected and, when
// its record is known, it belongs to the selected project (a scope left over
// from another project is not a valid target). A scope missing from
// scopesById is accepted: a freshly created one is not live-synced yet.
function hasValidCurrentScope() {
  const state = store.getState();
  const scopeId = state?.scopes?.selectedScopeId;
  if (!scopeId) return false;
  const scope = state?.scopes?.scopesById?.[scopeId];
  const projectId = state?.projects?.selectedProjectId;
  if (
    scope &&
    projectId != null &&
    String(scope.projectId) !== String(projectId)
  )
    return false;
  return true;
}

db.points.hook("creating", function (primKey, obj) {
  if (_skipOwnershipGuard) return;
  if (obj.scopeId === undefined) {
    const scopeId = getCurrentScopeId();
    if (scopeId) obj.scopeId = scopeId;
  }
});

// --- UNDO HOOKS ---

registerUndoHooks(db);
// Undo / redo re-stamp the restored annotations / points (undoManager): a
// painted part restored with its host keeps its « à vérifier » state.
onUndoRedoApplied(syncMeshPaintsAfterUndoService);

// --- SOFT DELETE MIDDLEWARE ---

const SOFT_DELETE_TABLES = new Set([
  "listings",
  "entities",
  "maps",
  "baseMaps",
  "baseMapViews",
  "blueprints",
  "annotations",
  "annotationTemplates",
  "markers",
  "points",
  "zonings",
  "materials",
  "relsZoneEntity",
  "entitiesProps",
  "legends",
  "relationsEntities",
  "reports",
  "portfolioPages",
  "portfolioBaseMapContainers",
  "entityModels",
  "baseMapVersions",
  "layers",
  "relAnnotationSubtractions",
  "relAnnotationMeshCells",
  "relAnnotationOpenings",
  "dimensions3d", // legacy — replaced by COTE annotations
  "meshes3d",
  "povs",
  "zones",
  "relsZoneAnnotation",
  "resources",
  "photos",
  "photoPlans",
  "orthophotos",
  "reconstructionFrames",
  "businessObjects",
  "relsBusinessObjectAnnotation",
  "relsBusinessObjectResource",
  "globalLayers",
  "workPackages",
  "relsWorkPackageAnnotation",
  "relsPhaseAnnotation",
  "plannings",
  "planningResources",
  "planningSlots",
  "relsScopeListing",
  "meshPaints",
  "blocks",
  "comments",
  "aiSessions",
  "referencePoints",
  "annotationGroups",
  "anchorNetworks",
]);

let _skipSoftDelete = false;

export function withHardDelete(fn) {
  _skipSoftDelete = true;
  return Promise.resolve(fn()).finally(() => {
    _skipSoftDelete = false;
  });
}

// Soft deletes made inside a derived (`tx.derivedWrite`) or no-undo
// (`tx.skipUndo`, see undoManager) transaction push no undo entry — same rule
// as the create / update hooks. The middleware runs inside the Dexie
// transaction zone, so the flagged Transaction is the current one.
function isUndoSkippedTransaction() {
  const tx = Dexie.currentTransaction;
  return Boolean(tx?.derivedWrite || tx?.skipUndo);
}

async function softDeleteByKeys(downlevelTable, req, tableName) {
  // Captured before any await: the undo entries of this delete join the step
  // of its transaction (undoManager.pushUndo).
  const undoTx = Dexie.currentTransaction;
  const existingRecords = await downlevelTable.getMany({
    trans: req.trans,
    keys: req.keys,
    cache: "immutable",
  });

  const now = new Date().toISOString();
  const deletedByUserIdMaster = getCurrentUserIdMaster();
  const valuesToPut = [];
  const undoEntries = [];

  for (let i = 0; i < req.keys.length; i++) {
    const record = existingRecords[i];
    if (record && !record.deletedAt) {
      assertNotReadOnlyScope(tableName, record);
      assertScopeSelected(tableName, record);
      assertNotLinkedListingContent(tableName, record);
      if (
        !_skipOwnershipGuard &&
        !OWNERSHIP_EXEMPT_TABLES.has(tableName) &&
        !canEditRecord(record, deletedByUserIdMaster) &&
        !isEditorBypassAllowed(tableName, record)
      ) {
        throw new OwnershipError();
      }
      const softDeleted = {
        ...record,
        deletedAt: now,
        deletedByUserIdMaster,
        updatedAt: now,
      };
      valuesToPut.push(softDeleted);

      if (UNDO_TABLES.has(tableName) && !isUndoSkippedTransaction()) {
        undoEntries.push({
          table: tableName,
          type: "delete",
          key: req.keys[i],
          before: { ...record },
          after: { ...softDeleted },
        });
      }
    }
  }

  if (valuesToPut.length === 0) {
    return { numFailures: 0, failures: {}, lastResult: undefined };
  }

  const result = await downlevelTable.mutate({
    type: "put",
    trans: req.trans,
    values: valuesToPut,
  });

  undoEntries.forEach((entry) => pushUndo(entry, undoTx));

  return result;
}

async function softDeleteByRange(downlevelTable, req, tableName) {
  const undoTx = Dexie.currentTransaction;
  const queryResult = await downlevelTable.query({
    trans: req.trans,
    query: { index: req.range.index ?? null, range: req.range },
    values: true,
  });

  const now = new Date().toISOString();
  const deletedByUserIdMaster = getCurrentUserIdMaster();

  const recordsToDelete = queryResult.result.filter(
    (record) => !record.deletedAt
  );

  for (const record of recordsToDelete) {
    assertNotReadOnlyScope(tableName, record);
    assertScopeSelected(tableName, record);
    assertNotLinkedListingContent(tableName, record);
  }

  if (!_skipOwnershipGuard && !OWNERSHIP_EXEMPT_TABLES.has(tableName)) {
    for (const record of recordsToDelete) {
      if (
        !canEditRecord(record, deletedByUserIdMaster) &&
        !isEditorBypassAllowed(tableName, record)
      ) {
        throw new OwnershipError();
      }
    }
  }

  const valuesToPut = recordsToDelete.map((record) => ({
    ...record,
    deletedAt: now,
    deletedByUserIdMaster,
    updatedAt: now,
  }));

  if (valuesToPut.length === 0) {
    return { numFailures: 0, failures: {}, lastResult: undefined };
  }

  const result = await downlevelTable.mutate({
    type: "put",
    trans: req.trans,
    values: valuesToPut,
  });

  if (UNDO_TABLES.has(tableName) && !isUndoSkippedTransaction()) {
    recordsToDelete.forEach((record, i) => {
      pushUndo(
        {
          table: tableName,
          type: "delete",
          key: record.id ?? record.listingId,
          before: { ...record },
          after: { ...valuesToPut[i] },
        },
        undoTx
      );
    });
  }

  return result;
}

db.use({
  stack: "dbcore",
  name: "SoftDeleteMiddleware",
  create(downlevelDatabase) {
    return {
      ...downlevelDatabase,
      table(tableName) {
        const downlevelTable = downlevelDatabase.table(tableName);

        if (!SOFT_DELETE_TABLES.has(tableName)) {
          return downlevelTable;
        }

        return {
          ...downlevelTable,

          mutate(req) {
            if (_skipSoftDelete) {
              return downlevelTable.mutate(req);
            }

            if (req.type === "delete") {
              return softDeleteByKeys(downlevelTable, req, tableName);
            }

            if (req.type === "deleteRange") {
              return softDeleteByRange(downlevelTable, req, tableName);
            }

            return downlevelTable.mutate(req);
          },
        };
      },
    };
  },
});

export default db;
