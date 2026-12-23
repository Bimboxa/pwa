import db, { withSystemWrite } from "App/db/db";
import { getEffectiveOwner, normalizeOwnerId } from "App/db/ownership";
import sanitizeName from "Features/misc/utils/sanitizeName";
import parseDexieExportBlob from "Features/krtoFile/utils/parseDexieExportBlob";
import getScopeRelevantListings from "Features/krtoFile/utils/getScopeRelevantListings";
import collectReferencedPointIds from "Features/annotations/utils/collectReferencedPointIds";
import { isScopeBoundAnnotationInScope } from "Features/annotations/utils/templatelessAnnotations";
import { isOffsetZone } from "Features/offsetZones/utils/offsetZonePredicates";
import upsertCurrentUserInDirectory from "Features/usersDirectory/services/upsertCurrentUserInDirectory";
import generateImagePreview from "Features/images/utils/generateImagePreview";
import JSZip from "jszip";

export default async function createKrtoZip(scopeId, options) {
    const nameFileWithTimestamp = options?.nameFileWithTimestamp;

    // 1. Récupération du scope et du projet
    const scope = await db.scopes.get(scopeId);
    if (!scope) throw new Error(`Scope ${scopeId} not found`);

    // 1b. Users directory: record the saver's idMaster ⇔ trigram before the
    // export so the zip lets readers resolve the private-scope owner label.
    const currentUser = await upsertCurrentUserInDirectory();

    // Self-heal scope.createdByTrigram (the field the "Krto privé" banner
    // displays first): old scopes miss it, so when the saver IS the owner,
    // backfill it from their profile. System write: a metadata backfill must
    // not trip the local-change tracker mid-save.
    if (
        currentUser?.trigram &&
        !scope.createdByTrigram &&
        getEffectiveOwner(scope) === normalizeOwnerId(currentUser.userIdMaster)
    ) {
        await withSystemWrite(() =>
            db.scopes.update(scopeId, { createdByTrigram: currentUser.trigram })
        );
        scope.createdByTrigram = currentUser.trigram; // keep local copy in sync
    }

    const projectId = scope.projectId;
    const project = await db.projects.get(projectId);
    if (!project) throw new Error(`Project ${projectId} not found`);

    // Base map folders hidden in this scope (the eye of the SCOPE module's
    // « Contenu » tab). Their metadata rows (listings, baseMaps,
    // baseMapVersions, inline thumbnails / previews, hosted annotations) ship
    // as usual so the imported scope stays complete, but their heavy image
    // files are left out of the zip — the main lever against the backend's
    // request size limit (HTTP 413) on multi-folder projects.
    const disabledListingIds = new Set(
        scope.baseMapsSettings?.disabledListingIds ?? []
    );

    // 2. Récupération des listings liés au scope
    // - Listings avec scopeId === scopeId (scoped: LOCATED_ENTITY, BLUEPRINT)
    // - Listings du projet sans scopeId (shared: BASE_MAP, etc.)
    const allProjectListings = await db.listings
        .where("projectId")
        .equals(projectId)
        .toArray();

    const relevantListings = getScopeRelevantListings(allProjectListings, scopeId);

    const listingIds = new Set(relevantListings.map((l) => l.id));
    const listingKeys = new Set(relevantListings.map((l) => l.key).filter(Boolean));

    // Tables avec scopeId direct
    const tablesWithScopeId = new Set([
        "baseMapViews", "syncFiles", "layers", "globalLayers",
        "portfolioBaseMapContainers", "meshes3d", "povs",
        "scopeConfigs",
        // Links to listings of OTHER scopes ("Depuis un autre Krto"): the
        // host zip ships the rel rows only — the linked content belongs to
        // the source scope's own zip (getScopeRelevantListings ignores
        // linked listings on purpose).
        "relsScopeListing",
        // Blocks (Features/blocks): the block rows; their members ship with
        // their listing, their instances as scope-bound annotations.
        "blocks",
        // AI sessions (Features/aiSessions): the trace of the AI sessions
        // launched in the scope (launcher, tokens, cost, detected templates).
        "aiSessions",
        // Reference points (Features/referencePoints): the scope's named
        // landmarks, in absolute world coordinates.
        "referencePoints",
        // Annotation groups (Features/annotationGroups): the scope's groups
        // (annotation.annotationGroupId points at them).
        "annotationGroups",
        // Anchor networks (Features/anchorNetworks): the scope's chains of
        // anchor points, per base map.
        "anchorNetworks",
    ]);

    // Tables avec listingId (sans projectId)
    const tablesWithListingIdOnly = new Set([
        "zonings", "legends", "markers", "relationsEntities", "reports",
    ]);

    // Tables avec listingKey (entitiesProps)
    const tablesWithListingKey = new Set(["entitiesProps"]);

    // Tables avec projectId + listingId
    // portfolioPages: créées via useCreateEntity, qui pose projectId+listingId
    // mais pas scopeId — donc on filtre par projectId+listingId comme entities/maps.
    // On garde baseMapVersions ici (y compris les versions supprimées : ce ne sont
    // que des métadonnées légères). Seuls les fichiers (lourds) sont traités à part.
    const tablesWithProjectIdAndListingId = new Set([
        "baseMaps", "baseMapVersions", "entities", "maps", "materials", "relsZoneEntity",
        "annotations", "annotationTemplates",
        "portfolioPages",
        "zones", "relsZoneAnnotation",
        "businessObjects", "relsBusinessObjectAnnotation",
        // Document highlights linked to business objects: the rel rows ship,
        // the PDF file does not (it stays a project / scope resource).
        "relsBusinessObjectResource",
        // Work packages + time planning of PLANNING listings (rows carry
        // projectId + listingId).
        "workPackages", "relsWorkPackageAnnotation",
        // Phases of the annotations (PHASING listings).
        "relsPhaseAnnotation",
        "plannings", "planningResources", "planningSlots",
        // Photos: rows carry projectId + listingId (PHOTO album listing, kept
        // by relevantListings above); their image files carry the same
        // listingId so the files filter ships them too. The photo point is
        // inline on the row (no db.points involvement).
        "photos",
        "photoPlans",
        // NOT "orthophotos": of an orthomosaic base map, only the resulting
        // image (a regular base map version) ships. The unit orthophotos —
        // rows, rectified images, original photos — stay on the device and
        // are saved apart, in their own zip (orthophotos/services/
        // orthophotosArchiveServices, docs/baseMaps/ORTHOPHOTOS.md).
        // NOT "reconstructionFrames" either: the images of a 3D
        // reconstruction base map stay on the device, like its GLB and its
        // video (docs/baseMaps/RECONSTRUCTION_3D.md).
        // Painted mesh parts (« Pinceau » 3D): listingId = the PAINTING
        // template's listing (scope content); the host is remapped through
        // hostAnnotationId on duplicate (remapDexieExportIds SIMPLE_FK).
        "meshPaints",
        // Comments (Features/comments): rows carry projectId + listingId
        // (scope-bound COMMENT listing); their image files carry the same
        // listingId so the files filter ships them too.
        "comments",
    ]);

    // Points: annotation geometry lives in db.points, but a point row's
    // listingId is NOT reliable (paste/clone paths historically omitted it,
    // and it may diverge from the annotation's listing). The snapshot contract
    // is: every point referenced by an exported annotation must be in the ZIP.
    // So the points table is filtered on the referenced-id set collected from
    // the exported annotations (live + tombstones — the ZIP is a full
    // snapshot), via the same collectReferencedPointIds the read/purge paths
    // use. Unreferenced (orphan) points are intentionally dropped.
    // Offset zones (Features/offsetZones) belong to their base map: no
    // listing, no scope. They ship with the base maps of the zip.
    const exportedBaseMapIds = new Set(
        (await db.baseMaps.where("projectId").equals(projectId).toArray())
            .filter((b) => listingIds.has(b.listingId))
            .map((b) => b.id)
    );
    // (The vectors imported with a base map are one of its files — the
    // vector pack, Features/vectorImport — and ship with them.)
    const isExportedOffsetZone = (a) =>
        isOffsetZone(a) && exportedBaseMapIds.has(a.baseMapId);

    const exportedAnnotations = (
        await db.annotations.where("projectId").equals(projectId).toArray()
    ).filter(
        (a) =>
            listingIds.has(a.listingId) ||
            isExportedOffsetZone(a) ||
            // templateless annotations ("Dessin" tool): no listing, scoped
            // by their own scopeId
            isScopeBoundAnnotationInScope(a, scopeId)
    );
    const referencedPointIds = collectReferencedPointIds(exportedAnnotations);

    // Images of the templateless IMAGE annotations: their file rows carry no
    // listingId, whitelisted like the POV thumbnails below.
    const templatelessImageFileNames = new Set(
        exportedAnnotations
            .filter((a) => !a.deletedAt && isScopeBoundAnnotationInScope(a, scopeId))
            .map((a) => a.image?.fileName)
            .filter(Boolean)
    );
    // 2bis. Versions de baseMap supprimées (soft-delete) : on conserve la version
    // dans le JSON, mais on exclut son image du zip pour éviter de l'alourdir avec
    // des fichiers orphelins.
    const versions = (
        await db.baseMapVersions.where("projectId").equals(projectId).toArray()
    ).filter((v) => listingIds.has(v.listingId));

    const liveVersionFileNames = new Set();
    const deletedVersionFileNames = new Set();
    for (const v of versions) {
        const fn = v.image?.fileName;
        if (!fn) continue;
        (v.deletedAt ? deletedVersionFileNames : liveVersionFileNames).add(fn);
    }
    // Un fichier encore référencé par une version vivante ne doit JAMAIS être exclu
    // (cas où plusieurs versions partagent la même image, ex. duplication).
    for (const fn of liveVersionFileNames) deletedVersionFileNames.delete(fn);

    // 2ter. POV thumbnails: their file rows carry no listingId (a POV belongs
    // to no listing), so the standard files filter would drop them. Whitelist
    // them explicitly (live POVs only — deleted POVs keep their tombstone row
    // in the export but their image is excluded, like deleted versions).
    // `rawImage` (the full-resolution capture) is DELIBERATELY not whitelisted:
    // it would blow up the zip and it is regenerable from the POV module. Its
    // reference is stripped from the exported pov rows below (step 4).
    const scopePovs = (
        await db.povs.where("scopeId").equals(scopeId).toArray()
    ).filter((p) => !p.deletedAt);
    // Image files of the unit orthophotos (rectified images + original
    // photos): they carry the base map listingId but never ship — see the
    // "orthophotos" note in tablesWithProjectIdAndListingId.
    const orthophotoFileNames = new Set(
        (await db.orthophotos.where("projectId").equals(projectId).toArray())
            .flatMap((o) => [o.orthoImage?.fileName, o.sourceImage?.fileName])
            .filter(Boolean)
    );

    // Same for the images of the 3D reconstruction base maps.
    const reconstructionFileNames = new Set(
        (
            await db.reconstructionFrames
                .where("projectId")
                .equals(projectId)
                .toArray()
        )
            .map((f) => f.image?.fileName)
            .filter(Boolean)
    );

    const povImageFileNames = new Set(
        scopePovs
            .flatMap((p) => [p.image?.fileName, p.transformedImage?.fileName])
            .filter(Boolean)
    );

    // 2quater. PDF pages kept as the source of base maps (resources with
    // kind = "PDF_PAGE", see ensurePdfPageResourcesService): unlike hand
    // uploaded resources, their single-page file DOES ship — it is what
    // makes "Régénérer depuis le PDF" work after an import on another
    // device. Whitelisted like POV thumbnails (their file rows carry no
    // listingId). Only pages referenced by a live base map of the project,
    // outside the hidden folders (their heavy files stay out, like the images).
    const projectBaseMaps = await db.baseMaps
        .where("projectId")
        .equals(projectId)
        .toArray();
    const referencedResourceIds = new Set(
        projectBaseMaps
            .filter((b) => !b.deletedAt && !disabledListingIds.has(b.listingId))
            .map((b) => b.createdFrom?.resourceId)
            .filter(Boolean)
    );
    const projectResources = await db.resources
        .where("projectId")
        .equals(projectId)
        .toArray();
    const pdfPageResourceFileNames = new Set(
        projectResources
            .filter(
                (r) =>
                    !r.deletedAt &&
                    (r.kind === "PDF_PAGE" || r.kind === "PDF_SOURCE") &&
                    r.fileName &&
                    referencedResourceIds.has(r.id)
            )
            .map((r) => r.fileName)
    );

    // 2quinquies. Inline low-res previews for the base maps of the hidden
    // folders: their image files are not shipped (see the files filter
    // below), so the importing device draws the preview under the
    // annotations instead of a blank page (BaseMap.createFromRecord). The
    // preview is generated once, lazily, from the local file and persisted on
    // the row — only here, only for hidden folders: base maps that never get
    // hidden never pay for it. A failure must not block the save.
    // System write: a metadata backfill must not trip the local-change
    // tracker mid-save.
    if (disabledListingIds.size > 0) {
        await backfillHiddenBaseMapPreviews({
            versions,
            projectBaseMaps,
            disabledListingIds,
        });
    }

    // 3. Export via Dexie
    const blob = await db.export({
        // Scan base map heavy data is local only: never read by a save.
        skipTables: ["scene3dAssets"],
        filter: (table, value) => {
            if (!value) return false;

            // Le projet
            if (table === "projects") return value.id === projectId;

            // Le scope
            if (table === "scopes") return value.id === scopeId;

            // Listings filtrés
            if (table === "listings") return listingIds.has(value.id);

            // Blueprints (ont scopeId directement)
            if (table === "blueprints") return value.scopeId === scopeId;

            // Tables avec projectId uniquement
            if (table === "entityModels" || table === "relAnnotationMappingCategory") {
                return value.projectId === projectId;
            }

            // Ressources du projet : la ligne de métadonnées (thumbnail inline
            // compris) part dans le zip, mais PAS le fichier principal — sa
            // ligne db.files n'a volontairement pas de listingId, donc le
            // filtre files ci-dessous l'exclut par construction (même
            // mécanisme que pov.rawImage). L'utilisateur ré-attache le fichier
            // en local depuis le panneau Ressources après import.
            // Périmètre : les ressources SCOPE d'une autre scope ne partent pas.
            if (table === "resources") {
                if (value.projectId !== projectId) return false;
                return value.visibility !== "SCOPE" || value.scopeId === scopeId;
            }

            // Tables indexées par scopeId
            if (tablesWithScopeId.has(table)) return value.scopeId === scopeId;

            // Points : filtrés par référence (voir referencedPointIds ci-dessus),
            // jamais par listingId.
            if (table === "points") return referencedPointIds.has(value.id);

            // Fichiers : on exclut les images des versions supprimées orphelines
            // et celles des dossiers de fonds de plan masqués dans le scope.
            // Whole row excluded, not just its blob: the import is a bulkPut
            // (overwriteValues), so a blob-less row would overwrite the file
            // the importing device may already have. An absent row leaves the
            // local row untouched.
            if (table === "files") {
                if (
                    povImageFileNames.has(value.fileName) ||
                    pdfPageResourceFileNames.has(value.fileName) ||
                    templatelessImageFileNames.has(value.fileName)
                ) {
                    return value.projectId === projectId;
                }
                return (
                    value.projectId === projectId &&
                    listingIds.has(value.listingId) &&
                    !disabledListingIds.has(value.listingId) &&
                    !deletedVersionFileNames.has(value.fileName) &&
                    !orthophotoFileNames.has(value.fileName) &&
                    !reconstructionFileNames.has(value.fileName)
                );
            }

            // Detail baseMaps belong to no listing (listingId null) — keep
            // them by projectId. They ship no file (image.fileName absent),
            // only the inline thumbnail; the image is regenerated from the
            // source PDF once the resource file is re-attached.
            if (table === "baseMaps" && value.isDetail) {
                return value.projectId === projectId;
            }

            // Blocks base maps (Features/blocks) belong to no listing either:
            // project-shared like any base map, they and their versions carry
            // isBlocksBaseMap. White pages: no file to ship.
            if (
                (table === "baseMaps" || table === "baseMapVersions") &&
                value.isBlocksBaseMap
            ) {
                return value.projectId === projectId;
            }

            // Templateless annotations ("Dessin" tool): no listing
            if (
                table === "annotations" &&
                isScopeBoundAnnotationInScope(value, scopeId)
            ) {
                return value.projectId === projectId;
            }

            // Offset zones of the exported base maps: no listing, no scope
            if (table === "annotations" && isExportedOffsetZone(value)) {
                return value.projectId === projectId;
            }

            // Tables avec projectId + listingId
            if (tablesWithProjectIdAndListingId.has(table)) {
                return value.projectId === projectId && listingIds.has(value.listingId);
            }

            // Tables avec listingId uniquement
            if (tablesWithListingIdOnly.has(table)) {
                return listingIds.has(value.listingId);
            }

            // entitiesProps (utilise listingKey)
            if (tablesWithListingKey.has(table)) {
                return listingKeys.has(value.listingKey);
            }

            // Users directory: idMaster ⇔ trigram, shipped whole (tiny) so
            // readers can resolve the private-scope owner label offline.
            if (table === "usersDirectory") return true;

            // Tables ignorées (orgaData, projectFiles, baseMapTransforms, portfolios [deleted v14])
            return false;
        },
    });

    // 4. Traitement
    const jsonData = await parseDexieExportBlob(blob);
    const zip = new JSZip();

    // Self-consistency: a point referenced by a LIVE annotation must be live in
    // the snapshot. The local DB can hold referenced-but-tombstoned points
    // (annotation deleted → points soft-deleted → annotation restored without
    // its rows); exporting the tombstone would keep the restored scope broken.
    const liveReferencedPointIds = collectReferencedPointIds(
        exportedAnnotations.filter((a) => !a.deletedAt)
    );
    const pointsTableData = jsonData.data.data.find((t) => t.tableName === "points");
    if (pointsTableData?.rows) {
        for (const row of pointsTableData.rows) {
            if (row?.deletedAt && liveReferencedPointIds.has(row.id)) {
                delete row.deletedAt;
                delete row.deletedByUserIdMaster;
            }
        }
    }

    // POV full-resolution images are not shipped (see step 2ter): drop the
    // dangling reference too. remapDexieExportIds builds its fileNameMap from
    // the exported `files` rows, so a surviving rawImage.fileName would get no
    // mapping and a duplicated scope would point at the source machine's file.
    // Template visibility (the eye) is per-scope LOCAL state on each device
    // (scopeVisibility slice + localStorage), never exported: strip the legacy
    // `hidden` flag rows may still carry from the former persisted model.
    const templatesTableData = jsonData.data.data.find(
        (t) => t.tableName === "annotationTemplates"
    );
    if (templatesTableData?.rows) {
        for (const row of templatesTableData.rows) {
            if (row && "hidden" in row) delete row.hidden;
        }
    }

    const povsTableData = jsonData.data.data.find((t) => t.tableName === "povs");
    if (povsTableData?.rows) {
        for (const row of povsTableData.rows) {
            if (row?.rawImage) delete row.rawImage;
        }
    }

    // On repère la table 'files'
    const filesTableData = jsonData.data.data.find((t) => t.tableName === "files");

    if (filesTableData && filesTableData.rows) {
        const imgFolder = zip.folder("images");

        filesTableData.rows.forEach((row) => {
            if (row.fileArrayBuffer && row.fileName) {
                imgFolder.file(row.fileName, row.fileArrayBuffer, { base64: true });
                delete row.fileArrayBuffer;
            }
        });
    }

    // 5. Ajout du JSON nettoyé
    zip.file("project_data.json", JSON.stringify(jsonData));

    // 6. Génération du nom (scope name + project name)
    const scopeName = sanitizeName(scope.name || "scope");
    const projectName = sanitizeName(project.name || "project");
    const timestamp = Date.now();
    const baseName = `${projectName}_${scopeName}`;
    const filename = nameFileWithTimestamp
        ? `${baseName}_${timestamp}.zip`
        : `${baseName}.zip`;

    // 7. Génération du Blob ZIP final
    const zipBlob = await zip.generateAsync({
        type: "blob",
        compression: "DEFLATE",
        compressionOptions: { level: 6 }
    });

    return new File([zipBlob], filename, { type: "application/zip" });
}

// Generates and persists `image.preview` (generateImagePreview) on the live
// base map versions — and legacy version-less base maps — of the hidden
// folders that lack one, when their image file is available locally. Never
// throws: a preview is a nicety of the imported scope, not a save condition.
async function backfillHiddenBaseMapPreviews({
    versions,
    projectBaseMaps,
    disabledListingIds,
}) {
    const baseMapIdsWithVersions = new Set(versions.map((v) => v.baseMapId));

    // [table, id, image] of every image row needing a preview
    const targets = [];
    for (const v of versions) {
        if (v.deletedAt || !disabledListingIds.has(v.listingId)) continue;
        if (!v.image?.fileName || v.image.preview) continue;
        targets.push(["baseMapVersions", v.id, v.image]);
    }
    for (const b of projectBaseMaps) {
        if (b.deletedAt || !disabledListingIds.has(b.listingId)) continue;
        if (baseMapIdsWithVersions.has(b.id)) continue;
        if (!b.image?.fileName || b.image.preview) continue;
        targets.push(["baseMaps", b.id, b.image]);
    }
    if (targets.length === 0) return;

    for (const [table, id, image] of targets) {
        try {
            const fileRecord = await db.files.get(image.fileName);
            if (!fileRecord?.fileArrayBuffer) continue;
            const file = new File([fileRecord.fileArrayBuffer], image.fileName, {
                type: fileRecord.fileMime,
            });
            const preview = await generateImagePreview(file);
            await withSystemWrite(() =>
                db.table(table).update(id, { "image.preview": preview })
            );
        } catch (error) {
            console.warn("[createKrtoZip] preview backfill failed", table, id, error);
        }
    }
}
