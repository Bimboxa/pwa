import { nanoid } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";

import {
  triggerAnnotationsUpdate,
  triggerAnnotationTemplatesUpdate,
} from "Features/annotations/annotationsSlice";

import useMainBaseMap from "./useMainBaseMap";
import { createAutoNumberLabelAllocator } from "Features/annotations/services/getNextAutoNumberLabelAsync";
import requestSubtractOnContactSync from "Features/annotations/services/requestSubtractOnContactSync";
import stripSubtractionReadFields from "Features/annotations/utils/stripSubtractionReadFields";

import getPolygonsPointsFromStripAnnotation from "Features/annotations/utils/getPolygonsPointsFromStripAnnotation";
import applyStripElevation, {
  getStripElevationOffsetZ,
} from "Features/annotations/utils/applyStripElevation";
import duplicateAnnotationPoints from "Features/annotations/utils/duplicateAnnotationPoints";
import prepareFootprintCloneSource from "Features/annotations/utils/prepareFootprintCloneSource";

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

export default function useCloneAnnotationsAndEntities() {
  const dispatch = useDispatch();
  const baseMap = useMainBaseMap();
  const projectId = useSelector((s) => s.projects.selectedProjectId);

  const _newAnnotation = useSelector(
    (state) => state.annotations.newAnnotation
  );
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);

  return async (annotations, options) => {
    if (!annotations || annotations.length === 0) return [];

    let newAnnotation = options?.newAnnotation;
    if (!newAnnotation) newAnnotation = _newAnnotation;

    const stripElevation = options?.stripElevation;
    // Default true = reuse source point refs (legacy behavior). false = mint
    // brand-new db.points so the duplicate is fully independent.
    const keepOriginalPoints = options?.keepOriginalPoints ?? true;
    // Sources whose copies always get their own points (the plan projection
    // of a 3D mesh: its points are re-minted at every write of the mesh).
    const ownPointsAnnotationIds = new Set(
      options?.ownPointsAnnotationIds ?? []
    );
    const imageSize = baseMap?.getImageSize?.() ?? baseMap?.image?.imageSize;

    // 1. Prepare all items in memory
    const allAnnotations = [];
    const allPoints = [];
    // Listing auto-numbering: copies get the next numbers of the batch.
    const allocateAutoLabel = createAutoNumberLabelAllocator();

    for (const sourceAnnotation of annotations) {
      // A read-only footprint (annotation of another base map shown on this
      // one, projection…) is copied onto the DISPLAYED base map, from its
      // geometry in this base map's pixels, with points of its own.
      const isFootprint = Boolean(sourceAnnotation?.isForeignFootprint);
      const annotation = prepareFootprintCloneSource(sourceAnnotation, {
        baseMapId: baseMap?.id,
      });
      const isPolygonToPolyline =
        annotation.type === "POLYGON" && newAnnotation.type === "POLYLINE";
      const hasCuts =
        Array.isArray(annotation.cuts) && annotation.cuts.length > 0;
      const shouldSplitIntoMultiple = isPolygonToPolyline && hasCuts;

      const isStripToPolygon =
        annotation.type === "STRIP" && newAnnotation.type === "POLYGON";

      const isToStrip =
        newAnnotation.type === "STRIP" && annotation.type !== "STRIP";

      const itemsToCreate = [];

      if (shouldSplitIntoMultiple) {
        itemsToCreate.push({ points: annotation.points, cuts: [] });
        annotation.cuts.forEach((cut) => {
          if (cut.points && cut.points.length > 0) {
            itemsToCreate.push({ points: cut.points, cuts: [] });
          }
        });
      } else if (isStripToPolygon) {
        const polygonsPoints = getPolygonsPointsFromStripAnnotation(
          annotation,
          baseMap.meterByPx
        );
        polygonsPoints.forEach((points) => {
          itemsToCreate.push({ points, cuts: [] });
        });
      } else {
        itemsToCreate.push({
          points: annotation.points,
          cuts: annotation.cuts,
        });
      }

      for (const item of itemsToCreate) {
        const annotationId = nanoid();

        // Build annotation record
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
          ...newAnnotation,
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

        if (isPolygonToPolyline || isStripToPolygon) {
          clonedAnnotation.closeLine = true;
        }

        if (isToStrip) {
          clonedAnnotation.stripOrientation = 1;
          if (annotation.type === "POLYGON" || annotation.closeLine) {
            clonedAnnotation.closeLine = true;
            const signedArea = getSignedArea(item.points);
            clonedAnnotation.stripOrientation = signedArea >= 0 ? 1 : -1;
          }
        }

        // Place the band's 3D surface at the TOP or BOTTOM of the source wall.
        // Runs AFTER the ...newAnnotation spread so the template's offsetZ is
        // overridden by the source wall's offsetZ.
        if (
          isToStrip &&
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

        // Create independent points unless the caller opted to keep originals.
        // Runs last so we remap the final geometry (after strip-elevation).
        let finalAnnotation = clonedAnnotation;
        if (
          !keepOriginalPoints ||
          isFootprint ||
          ownPointsAnnotationIds.has(annotation.id)
        ) {
          const { annotation: remapped, pointRecords } = duplicateAnnotationPoints(
            clonedAnnotation,
            { imageSize, projectId, baseMapId: annotation.baseMapId, listingId: annotation.listingId }
          );
          finalAnnotation = remapped;
          if (pointRecords.length > 0) allPoints.push(...pointRecords);
        }

        allAnnotations.push(finalAnnotation);
      }
    }

    // 2. Build mapping category rels from template (fetch template once per unique ID)
    const uniqueTemplateIds = [
      ...new Set(allAnnotations.map((a) => a.annotationTemplateId).filter(Boolean)),
    ];
    const templates =
      uniqueTemplateIds.length > 0
        ? await db.annotationTemplates.bulkGet(uniqueTemplateIds)
        : [];
    const templateById = new Map();
    for (const t of templates) {
      if (t) templateById.set(t.id, t);
    }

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

    // 3. Execute all writes in a single transaction
    const tables = [db.annotations, db.relAnnotationMappingCategory];
    if (allPoints.length > 0) tables.push(db.points);

    await db.transaction("rw", tables, async () => {
      if (allPoints.length > 0) {
        await db.points.bulkAdd(allPoints);
      }
      if (allAnnotations.length > 0) {
        await db.annotations.bulkAdd(allAnnotations);
      }
      if (allMappingRels.length > 0) {
        await db.relAnnotationMappingCategory.bulkAdd(allMappingRels);
      }
    });

    // « Soustraire au contact »: each copy is subtracted from what it touches.
    requestSubtractOnContactSync(allAnnotations.map((a) => a.id));

    // 4. Single Redux dispatches
    dispatch(triggerAnnotationsUpdate());
    dispatch(triggerAnnotationTemplatesUpdate());

    return allAnnotations;
  };
}
