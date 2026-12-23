import db, { withHardDelete } from "App/db/db";
import { isScopeBoundAnnotationInScope } from "Features/annotations/utils/templatelessAnnotations";

export default async function clearScopeDataService(scopeId) {
    if (!scopeId) throw new Error("scopeId manquant");

    console.log("[clearScopeDataService] clearing data for scope", scopeId);

    // 1. Collecter les ids dépendants (listings du scope)
    const listings = await db.listings.where("scopeId").equals(scopeId).toArray();
    const listingIds = listings.map((l) => l.id);
    const listingKeys = listings.map((l) => l.key).filter(Boolean);
    // Base map image files are project-shared and a restored zip may not
    // carry them (folders hidden in the scope at save time ship their
    // baseMaps / baseMapVersions rows without their files — createKrtoZip).
    // Hard-deleting them here would lose the local images for good, so they
    // are kept: the import's bulkPut overwrites the rows the zip carries and
    // a leftover orphan blob is harmless.
    const fileListingIds = listings
        .filter((l) => l.entityModel?.type !== "BASE_MAP")
        .map((l) => l.id);

    // 2. Hard delete en cascade
    await withHardDelete(async () => {
        // Tables avec scopeId direct
        await db.baseMapViews.where("scopeId").equals(scopeId).delete();
        await db.blueprints.where("scopeId").equals(scopeId).delete();
        await db.syncFiles.where("scopeId").equals(scopeId).delete();
        await db.portfolioPages.where("scopeId").equals(scopeId).delete();
        await db.portfolioBaseMapContainers.where("scopeId").equals(scopeId).delete();
        await db.layers.where("scopeId").equals(scopeId).delete();
        await db.globalLayers.where("scopeId").equals(scopeId).delete();
        await db.scopeConfigs.where("scopeId").equals(scopeId).delete();
        // Links to listings of other scopes (host side) and links OF this
        // scope's listings into other scopes (source side, now dangling).
        await db.relsScopeListing.where("scopeId").equals(scopeId).delete();
        await db.relsScopeListing.where("sourceScopeId").equals(scopeId).delete();
        // Painted mesh parts made in this scope (the painting template's
        // listing is cascaded below too: a host may live in another listing).
        await db.meshPaints.where("scopeId").equals(scopeId).delete();
        // Blocks of this scope (Features/blocks). Their blocks base maps are
        // project-shared, like every base map: kept.
        await db.blocks.where("scopeId").equals(scopeId).delete();
        // Comments of this scope (Features/comments); their image files go
        // with the COMMENT listing below (fileListingIds).
        await db.comments.where("scopeId").equals(scopeId).delete();
        // Reference points of this scope (Features/referencePoints).
        await db.referencePoints.where("scopeId").equals(scopeId).delete();
        // Annotation groups of this scope (Features/annotationGroups).
        await db.annotationGroups.where("scopeId").equals(scopeId).delete();
        // Anchor networks of this scope (Features/anchorNetworks).
        await db.anchorNetworks.where("scopeId").equals(scopeId).delete();

        // SCOPE-scoped resources (dropped in the panel with "Cette scope"):
        // their main file goes too unless another live resource shares it
        // (a duplicated scope reuses the same fileName).
        const scopeResources = (
            await db.resources.where("scopeId").equals(scopeId).toArray()
        ).filter((r) => r.visibility === "SCOPE");
        if (scopeResources.length > 0) {
            const removedIds = new Set(scopeResources.map((r) => r.id));
            const stillReferenced = new Set(
                (await db.resources.toArray())
                    .filter((r) => !removedIds.has(r.id) && !r.deletedAt && r.fileName)
                    .map((r) => r.fileName)
            );
            const fileNames = scopeResources
                .map((r) => r.fileName)
                .filter((fn) => fn && !stillReferenced.has(fn));
            await db.resources.bulkDelete([...removedIds]);
            if (fileNames.length > 0) await db.files.bulkDelete(fileNames);
        }

        // Tables liées par listingId (entities, maps, etc.)
        if (listingIds.length > 0) {
            await db.entities.where("listingId").anyOf(listingIds).delete();
            await db.maps.where("listingId").anyOf(listingIds).delete();
            if (fileListingIds.length > 0) {
                await db.files.where("listingId").anyOf(fileListingIds).delete();
            }
            await db.zonings.where("listingId").anyOf(listingIds).delete();
            await db.relsZoneEntity.where("listingId").anyOf(listingIds).delete();
            await db.zones.where("listingId").anyOf(listingIds).delete();
            await db.relsZoneAnnotation.where("listingId").anyOf(listingIds).delete();
            await db.businessObjects.where("listingId").anyOf(listingIds).delete();
            await db.relsBusinessObjectAnnotation.where("listingId").anyOf(listingIds).delete();
            await db.relsBusinessObjectResource.where("listingId").anyOf(listingIds).delete();
            await db.workPackages.where("listingId").anyOf(listingIds).delete();
            await db.relsWorkPackageAnnotation.where("listingId").anyOf(listingIds).delete();
            await db.relsPhaseAnnotation.where("listingId").anyOf(listingIds).delete();
            await db.plannings.where("listingId").anyOf(listingIds).delete();
            await db.planningResources.where("listingId").anyOf(listingIds).delete();
            await db.planningSlots.where("listingId").anyOf(listingIds).delete();
            if (listingKeys.length > 0) {
                await db.entitiesProps.where("listingKey").anyOf(listingKeys).delete();
            }
            await db.legends.where("listingId").anyOf(listingIds).delete();
            await db.relationsEntities.where("listingId").anyOf(listingIds).delete();
            await db.reports.where("listingId").anyOf(listingIds).delete();
            await db.baseMaps.where("listingId").anyOf(listingIds).delete();
            await db.baseMapVersions.where("listingId").anyOf(listingIds).delete();
            await db.annotations.where("listingId").anyOf(listingIds).delete();
            await db.annotationTemplates.where("listingId").anyOf(listingIds).delete();
            await db.photoPlans.where("listingId").anyOf(listingIds).delete();
            // db.orthophotos is left alone: the unit orthophotos are not
            // in the Krto zip, so a restore must not wipe the local ones.
            // Same for db.reconstructionFrames.
            await db.meshPaints.where("listingId").anyOf(listingIds).delete();
        }

        // Templateless annotations ("Dessin" tool): no listing, scoped by
        // their own scopeId (not indexed).
        await db.annotations
            .filter((a) => isScopeBoundAnnotationInScope(a, scopeId))
            .delete();

        // Points : filtrés d'abord par leur propre scopeId (stampé à la
        // création par le hook db.points — le listingId d'un point est peu
        // fiable et ne sert que de fallback pour les rows legacy sans scopeId).
        // Hors du bloc listingIds : un point du scope doit partir même si son
        // listing a disparu.
        const listingIdSet = new Set(listingIds);
        await db.points
            .filter(
                (p) =>
                    p.scopeId === scopeId ||
                    (!p.scopeId && listingIdSet.has(p.listingId))
            )
            .delete();

        // Listings (en dernier pour ne pas perdre la liste avant de cascader)
        await db.listings.where("scopeId").equals(scopeId).delete();
    });

    console.log("[clearScopeDataService] done for scope", scopeId);
}
