import { nanoid } from "@reduxjs/toolkit";
import { generateKeyBetween } from "fractional-indexing";
import { useSelector, useDispatch } from "react-redux";

import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";

import useUserEmail from "Features/auth/hooks/useUserEmail";
import useProjectBaseMapListings from "Features/baseMaps/hooks/useProjectBaseMapListings";
import useEnsureBaseMapListing from "Features/baseMaps/hooks/useEnsureBaseMapListing";

import getEntityPureDataAndFilesDataByKey from "Features/entities/utils/getEntityPureDataAndFilesDataByKey";
import { getWhitePageImageField } from "Features/baseMaps/utils/createWhitePageImage";

import db from "App/db/db";

export default function useCreateBaseMaps() {

    const dispatch = useDispatch();

    const listingId = useSelector((s) => s.mapEditor.selectedBaseMapsListingId);
    const projectBaseMapListings = useProjectBaseMapListings();
    const ensureBaseMapListing = useEnsureBaseMapListing();
    const { value: userEmail } = useUserEmail();

    return async (baseMaps, options) => {

        // options.listing lets callers target an explicit listing (e.g. one
        // just created, not yet visible in the redux-selected listing).
        // Fallback: first project listing, created (named from the
        // create-base-map section) when the project has none yet.
        const listing = await ensureBaseMapListing({
            listing:
                options?.listing ??
                projectBaseMapListings.find((l) => l.id === listingId),
        });
        if (!listing) {
            console.error("ERROR - No baseMap listing found (no project selected)");
            return [];
        }

        const table = listing.table ?? listing?.entityModel?.defaultTable;

        // The base maps listing sorts by `sortIndex` (fractional index) and
        // falls back to alphabetical name sorting when it is null — which
        // breaks page order (Page 1, Page 10, Page 11, Page 2, …). So we assign
        // a sortIndex to each created base map, in input (page) order, appended
        // after any base maps already present in the listing.
        const existing = (
            await db.baseMaps.where("listingId").equals(listing.id).toArray()
        ).filter((r) => !r.deletedAt);
        let prevSortIndex = existing
            .map((r) => r.sortIndex)
            .filter((s) => s != null)
            .reduce((max, s) => (max == null || s > max ? s : max), null);

        // 1. Preparation loop (sequential to preserve the input order — page
        // order for the "one base map per page" batch). All the image work
        // (imageSize, thumbnail) happens here, before any DB write, so each
        // record can be built complete in one shot (refWidth/refHeight,
        // placement, initial version) — no post-add update needed.
        const records = [];
        const versionRecords = [];
        const allFiles = [];

        for (const baseMap of baseMaps) {
            const sortIndex = generateKeyBetween(prevSortIndex, null);
            prevSortIndex = sortIndex;

            const entityId = nanoid();
            const versionId = nanoid();
            const result = await getEntityPureDataAndFilesDataByKey(
                {
                    name: baseMap.name,
                    // White page (baseMap.whitePage = { width, height }):
                    // no file, the image is synthesized at hydration.
                    image: baseMap.whitePage
                        ? getWhitePageImageField(baseMap.whitePage)
                        : { file: baseMap.imageFile },
                    ...(baseMap.whitePage && { whitePage: {} }),
                    meterByPx: baseMap.meterByPx,
                    sortIndex,
                    // PDF provenance (page + crop + dpi), null for images.
                    // versionId pins the version holding the PDF render —
                    // the one "Régénérer depuis le PDF" replaces.
                    createdFrom: baseMap.createdFrom
                        ? { ...baseMap.createdFrom, versionId }
                        : null,
                    // Print zone seeded by the creator (blank pages of a
                    // configuration); PDF pages resolve it at read time.
                    ...(baseMap.printZone && { printZone: baseMap.printZone }),
                    // Vectors of the PDF page (Features/pdfVectors): one
                    // binary file, stored with the files of the base map.
                    ...(baseMap.vectorPack?.file && {
                        vectorPack: { file: baseMap.vectorPack.file },
                    }),
                },
                {
                    entityId,
                    projectId: listing.projectId,
                    listingId: listing.id,
                    listingTable: table,
                    createdBy: userEmail,
                }
            );
            if (!result) continue;

            const { filesDataByKey } = result;
            // the pack is referenced by the `pdf` provenance, like the
            // vectors of a DXF / SVG import (vectorImportSource.js)
            const { vectorPack: vectorPackData, ...pureData } = result.pureData;

            if (filesDataByKey) {
                allFiles.push(...Object.values(filesDataByKey).flat());
            }

            const record = {
                id: entityId,
                createdBy: userEmail,
                listingId: listing.id,
                ...pureData,
                ...(vectorPackData?.fileName && {
                    pdf: {
                        // layers of the PDF: { name, initiallyHidden, count }
                        layers: baseMap.vectorPack.layers,
                        vectors: { fileName: vectorPackData.fileName },
                        // what was kept of the page, replayed by
                        // « Régénérer depuis le PDF »
                        filters: baseMap.vectorPack.filters,
                        objectCount: baseMap.vectorPack.objectCount,
                    },
                }),
                // stable key of the base map within a scope (configuration
                // item `key`), see useCreateBaseMapFromImage
                ...(baseMap.key && {
                    key: baseMap.key,
                    keyScopeId: baseMap.keyScopeId ?? null,
                }),
            };

            if (pureData.image?.imageSize) {
                record.refWidth = pureData.image.imageSize.width;
                record.refHeight = pureData.image.imageSize.height;

                // Persist the pre-computed 3D placement (same-page cuts) when
                // present, so the baseMap lands in the right spot in 3D.
                if (baseMap.position) {
                    record.orientation = baseMap.orientation;
                    record.angleDeg = baseMap.angleDeg;
                    record.position = baseMap.position;
                }

                // Tag as VERTICAL when dropped into a "coupes & élévations"
                // listing (verticalBaseMaps). This is the user's explicit
                // intent, so it overrides the placement's default HORIZONTAL
                // orientation (computeBaseMapsPlacements always returns
                // HORIZONTAL). Mirrors useCreateBaseMapFromImage so the PDF
                // import matches the blank-page path.
                if (listing?.verticalBaseMaps) {
                    record.orientation = "VERTICAL";
                }

                // Orientation explicitly picked by the user in the PDF creator
                // (Horiz. / Vert. toggle): wins over both rules above, and is
                // written even without a placement (no blueprint scale).
                if (baseMap.explicitOrientation) {
                    record.orientation = baseMap.explicitOrientation;
                }

                // Set up the version system with the initial version.
                versionRecords.push({
                    id: versionId,
                    baseMapId: entityId,
                    projectId: listing.projectId,
                    listingId: listing.id,
                    label: "Image d'origine",
                    fractionalIndex: "a0",
                    isActive: true,
                    image: pureData.image,
                    transform: { x: 0, y: 0, rotation: 0, scale: 1 },
                });
            }

            records.push(record);
        }

        // 2. Single transaction + single dispatch: one liveQuery invalidation
        // for the whole batch instead of ~4 per baseMap (each of which reloads
        // and re-hydrates every baseMap image of the project).
        if (records.length > 0) {
            await db.transaction(
                "rw",
                [db.files, db[table], db.baseMapVersions],
                async () => {
                    if (allFiles.length > 0) await db.files.bulkPut(allFiles);
                    await db[table].bulkAdd(records);
                    if (versionRecords.length > 0) {
                        await db.baseMapVersions.bulkAdd(versionRecords);
                    }
                }
            );
            dispatch(triggerEntitiesTableUpdate(table));
        }

        return records;
    }
}
