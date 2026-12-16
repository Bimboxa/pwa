import { nanoid } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";

import {
  triggerAnnotationsUpdate,
  triggerAnnotationTemplatesUpdate,
} from "Features/annotations/annotationsSlice";

import useMainBaseMap from "./useMainBaseMap";
import { createAutoNumberLabelAllocator } from "Features/annotations/services/getNextAutoNumberLabelAsync";

import getPolygonsPointsFromStripAnnotation from "Features/annotations/utils/getPolygonsPointsFromStripAnnotation";
import applyStripElevation, {
  getStripElevationOffsetZ,
} from "Features/annotations/utils/applyStripElevation";
import duplicateAnnotationPoints from "Features/annotations/utils/duplicateAnnotationPoints";
import prepareFootprintCloneSource, {
    ensurePointRefIds,
} from "Features/annotations/utils/prepareFootprintCloneSource";
import requestSubtractOnContactSync from "Features/annotations/services/requestSubtractOnContactSync";
import stripSubtractionReadFields from "Features/annotations/utils/stripSubtractionReadFields";

import db from "App/db/db";

// Compute signed area to determine polygon winding order.
// Positive = counter-clockwise, negative = clockwise.
function getSignedArea(points) {
    let area = 0;
    for (let i = 0; i < points.length; i++) {
        const j = (i + 1) % points.length;
        area += points[i].x * points[j].y;
        area -= points[j].x * points[i].y;
    }
    return area / 2;
}

export default function useCloneAnnotationAndEntity() {

    const dispatch = useDispatch();
    const baseMap = useMainBaseMap()
    const projectId = useSelector((s) => s.projects.selectedProjectId);

    const _newAnnotation = useSelector((state) => state.annotations.newAnnotation);
    const activeLayerId = useSelector((s) => s.layers?.activeLayerId);

    return async (sourceAnnotation, options) => {
        // A read-only footprint (annotation of another base map shown on
        // this one, projection…) is copied onto the DISPLAYED base map, from
        // its geometry in this base map's pixels, with points of its own.
        const isFootprint = Boolean(sourceAnnotation?.isForeignFootprint);
        const annotation = prepareFootprintCloneSource(sourceAnnotation, {
            baseMapId: baseMap?.id,
        });

        // options
        const part = options?.part;
        const stripElevation = options?.stripElevation;
        // Default true = reuse source point refs (legacy behavior). false = mint
        // brand-new db.points so the duplicate is fully independent.
        const keepOriginalPoints =
            (options?.keepOriginalPoints ?? true) && !isFootprint;
        const imageSize = baseMap?.getImageSize?.() ?? baseMap?.image?.imageSize;
        let newAnnotation = options?.newAnnotation;

        if (!newAnnotation) newAnnotation = _newAnnotation;

        console.log("CLONE with newAnnotation", newAnnotation, _newAnnotation, "part=", part?.kind)

        // 0. Part-based clone: when a sub-part of the annotation is selected
        // we ignore the host's points/cuts and use the part geometry directly.
        // - SEGMENT(S) / CUT_SEG / GUIDE → open polyline of the part's pointRefs
        // - CUT → closed polygon of the cut's pointRefs (host keeps its cut)
        const hasPart = part && part.kind && part.kind !== "NONE";

        // 1. Identify Logic: Are we splitting a Polygon with cuts into Polylines?
        const isPolygonToPolyline =
            !hasPart &&
            annotation.type === "POLYGON" && newAnnotation.type === "POLYLINE";
        const hasCuts = Array.isArray(annotation.cuts) && annotation.cuts.length > 0;
        const shouldSplitIntoMultiple = isPolygonToPolyline && hasCuts;

        const isStripToPolygon =
            !hasPart &&
            annotation.type === "STRIP" && newAnnotation.type === "POLYGON";

        const isToStrip = newAnnotation.type === "STRIP" && annotation.type !== "STRIP";

        // 2. Prepare the list of items (geometry sets) to create
        // Each item contains { points: [], cuts: [] }
        const itemsToCreate = [];

        if (hasPart) {
            // Batch mode: a non-contiguous multi-segment selection arrives as
            // `part.chains` — one chain per group of contiguous segments. Create
            // one polyline annotation per chain. Each chain may carry
            // `closesRing: true` when it covers an entire closed ring; the
            // resulting polyline gets closeLine=true so the wraparound segment
            // (last point → first point) is preserved.
            if (part.kind === "SEGMENTS" && Array.isArray(part.chains) && part.chains.length > 0) {
                for (const chain of part.chains) {
                    const refs = chain?.pointRefs || [];
                    if (refs.length < 2) continue;
                    itemsToCreate.push({
                        points: refs,
                        cuts: [],
                        closesRing: !!chain.closesRing,
                    });
                }
                if (itemsToCreate.length === 0) {
                    console.warn("[clone] no usable chain in part.chains", part);
                    return null;
                }
            } else {
                const pointRefs = Array.isArray(part.pointRefs) ? part.pointRefs : [];
                const minPoints = part.kind === "CUT" ? 3 : 2;
                if (pointRefs.length < minPoints) {
                    console.warn("[clone] part has too few points, aborting", part);
                    return null;
                }
                itemsToCreate.push({ points: pointRefs, cuts: [] });
            }
        }

        else if (shouldSplitIntoMultiple) {
            // A. Main Contour -> Becomes 1 independent Polyline
            itemsToCreate.push({
                points: annotation.points,
                cuts: [], // Polylines don't have cuts
            });

            // B. Each Cut -> Becomes 1 independent Polyline
            annotation.cuts.forEach((cut) => {
                if (cut.points && cut.points.length > 0) {
                    itemsToCreate.push({
                        points: cut.points,
                        cuts: [],
                    });
                }
            });
        }

        else if (isStripToPolygon) {
            const polygonsPoints = getPolygonsPointsFromStripAnnotation(annotation, baseMap.meterByPx);
            polygonsPoints.forEach((points) => {
                itemsToCreate.push({
                    points,
                    cuts: [],
                });
            });
        }

        else {
            // Standard Clone (1 to 1)
            // We preserve the cuts if we are not splitting
            itemsToCreate.push({
                points: annotation.points,
                cuts: annotation.cuts,
            });
        }

        // Footprint parts carry inline pixels only: give their refs an id so
        // new db.points are minted for them.
        if (isFootprint) {
            for (const item of itemsToCreate) {
                item.points = ensurePointRefIds(item.points);
            }
        }

        // 3. Build all records in memory (one item = one chain / geometry set),
        // then flush them in a SINGLE Dexie transaction + a SINGLE set of Redux
        // dispatches — instead of one transaction + ~4 dispatches per item.
        // Mirrors the batched sibling useCloneAnnotationsAndEntities.

        const allAnnotations = [];
        const allPoints = [];
        // Listing auto-numbering: copies get the next numbers of the batch.
        const allocateAutoLabel = createAutoNumberLabelAllocator();

        for (const item of itemsToCreate) {
            const annotationId = nanoid();

            // B. Annotation record
            // Strip the read-time fields (useAnnotationsV2 / useSelectedAnnotation)
            // so the source template is not persisted on the copy: a stale
            // `annotationTemplate` survived later template switches.
            const annotationCleaned = { ...annotation };
            delete annotationCleaned.annotationTemplate;
            delete annotationCleaned.annotationTemplateProps;
            delete annotationCleaned.annotationLabel;
            stripSubtractionReadFields(annotationCleaned, annotation);
            const clonedAnnotation = {
                ...annotationCleaned,
                ...newAnnotation, // Apply new type/styles from store
                id: annotationId,
                projectId,
                listingId: newAnnotation.listingId || annotation.listingId,
                points: item.points,
                cuts: item.cuts,
                ...(activeLayerId ? { layerId: activeLayerId } : {}),
            };
            const autoLabel = await allocateAutoLabel({
                listingId: clonedAnnotation.listingId,
                annotationTemplateId: clonedAnnotation.annotationTemplateId,
            });
            if (autoLabel) clonedAnnotation.label = autoLabel;

            // Part clones inherit the host's styles/template but must drop
            // host-only ring metadata that doesn't belong to the slice we kept.
            if (hasPart) {
                delete clonedAnnotation.guideLines;
                delete clonedAnnotation.isoHeightLines;
                delete clonedAnnotation.profileLines;
                delete clonedAnnotation.layoutLines;
                delete clonedAnnotation.heightCuts;
                delete clonedAnnotation.heightCutFaces;
                delete clonedAnnotation.innerLineFaces;
                delete clonedAnnotation.innerPoints;
                delete clonedAnnotation.innerLines;
                delete clonedAnnotation.hiddenSegmentsIdx;
                delete clonedAnnotation.isoHeightSegmentsIdx;
                delete clonedAnnotation.isExtEdgeSegmentsIdx;
                delete clonedAnnotation.isIntEdgeSegmentsIdx;
                delete clonedAnnotation.isNotchSegmentsIdx;
                delete clonedAnnotation.isFlatExtrusionSegmentsIdx;
                delete clonedAnnotation.hiddenSegmentsPointIds;
                delete clonedAnnotation.isoHeightSegmentsPointIds;
                delete clonedAnnotation.isExtEdgeSegmentsPointIds;
                delete clonedAnnotation.isIntEdgeSegmentsPointIds;
                delete clonedAnnotation.isNotchSegmentsPointIds;
                delete clonedAnnotation.isFlatExtrusionSegmentsPointIds;
                // Open vs closed line:
                //   CUT → closed polygon (or polyline-with-closeLine)
                //   SEGMENTS chain with closesRing → closed polyline
                //   other SEGMENT(S) / CUT_SEG / GUIDE → open polyline
                if (part.kind === "CUT") {
                    clonedAnnotation.closeLine = true;
                } else if (clonedAnnotation.type === "POLYLINE") {
                    clonedAnnotation.closeLine = item.closesRing === true;
                }
            }

            // Ensure lines are closed if converting from Polygon to Polyline
            if (isPolygonToPolyline || isStripToPolygon) {
                clonedAnnotation.closeLine = true;
            }

            // Handle conversion to STRIP
            if (isToStrip) {
                clonedAnnotation.stripOrientation = 1; // default
                // For polygon/closed-line → strip, orient band inside
                if (annotation.type === "POLYGON" || annotation.closeLine) {
                    clonedAnnotation.closeLine = true;
                    const signedArea = getSignedArea(item.points);
                    // CCW (positive area) → left side is inside → orientation 1
                    // CW (negative area) → right side is inside → orientation -1
                    clonedAnnotation.stripOrientation = signedArea >= 0 ? 1 : -1;
                }
            }

            // Place the band's 3D surface at the TOP or BOTTOM of the source
            // wall. Full clone only (part clones lack per-point offsets). Runs
            // after the ...newAnnotation spread so the source wall's offsetZ
            // overrides the template's.
            if (
                isToStrip &&
                !hasPart &&
                annotation.type === "POLYLINE" &&
                (stripElevation === "TOP" || stripElevation === "BOTTOM")
            ) {
                clonedAnnotation.offsetZ = getStripElevationOffsetZ(
                    annotation,
                    stripElevation
                );
                clonedAnnotation.points = applyStripElevation(
                    item.points,
                    stripElevation,
                    annotation
                );
            }

            // Create independent points unless the caller opted to keep
            // originals. Points are bulk-added BEFORE annotations in the shared
            // transaction below so refs resolve on the next read.
            let annotationToCreate = clonedAnnotation;
            if (!keepOriginalPoints) {
                const { annotation: remapped, pointRecords } =
                    duplicateAnnotationPoints(clonedAnnotation, {
                        imageSize,
                        projectId: annotation.projectId,
                        baseMapId: annotation.baseMapId,
                        listingId: annotation.listingId,
                    });
                annotationToCreate = remapped;
                if (pointRecords.length > 0) allPoints.push(...pointRecords);
            }

            allAnnotations.push(annotationToCreate);
        }

        // 4. Mapping-category rels — fetch each template once, not per item.
        const uniqueTemplateIds = [
            ...new Set(
                allAnnotations.map((a) => a.annotationTemplateId).filter(Boolean)
            ),
        ];
        const templates =
            uniqueTemplateIds.length > 0
                ? await db.annotationTemplates.bulkGet(uniqueTemplateIds)
                : [];
        const templateById = new Map();
        for (const t of templates) if (t) templateById.set(t.id, t);

        const allMappingRels = [];
        for (const a of allAnnotations) {
            if (!a.annotationTemplateId || !projectId) continue;
            const template = templateById.get(a.annotationTemplateId);
            const rawCategories = template?.mappingCategories ?? [];
            for (const entry of rawCategories) {
                if (typeof entry !== "string") continue;
                const parts = entry.split(":");
                if (parts.length !== 2) continue;
                allMappingRels.push({
                    id: nanoid(),
                    annotationId: a.id,
                    projectId,
                    nomenclatureKey: parts[0].trim(),
                    categoryKey: parts[1].trim(),
                    source: "annotationTemplate",
                });
            }
        }

        // 5. One transaction for every write.
        const tables = [db.annotations, db.relAnnotationMappingCategory];
        if (allPoints.length > 0) tables.push(db.points);

        await db.transaction("rw", tables, async () => {
            if (allPoints.length > 0) await db.points.bulkAdd(allPoints);
            if (allAnnotations.length > 0)
                await db.annotations.bulkAdd(allAnnotations);
            if (allMappingRels.length > 0)
                await db.relAnnotationMappingCategory.bulkAdd(allMappingRels);
        });

        // « Soustraire au contact »: each copy is subtracted from what it
        // touches.
        requestSubtractOnContactSync(allAnnotations.map((a) => a.id));

        // 6. Single set of Redux dispatches for the whole batch.
        dispatch(triggerAnnotationsUpdate());
        dispatch(triggerAnnotationTemplatesUpdate());

        // Return single object if only one created (backward compatibility),
        // else return array.
        return allAnnotations.length === 1 ? allAnnotations[0] : allAnnotations;
    };
}
