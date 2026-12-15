import { useDispatch, useSelector } from "react-redux";
import { nanoid } from "@reduxjs/toolkit";

import {
  triggerAnnotationsUpdate,
  triggerAnnotationTemplatesUpdate,
} from "Features/annotations/annotationsSlice";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import { isTemplatelessAnnotation } from "Features/annotations/utils/templatelessAnnotations";

import db from "App/db/db";

function parseMappingCategory(entry) {
  if (!entry) return null;
  if (typeof entry === "string") {
    const parts = entry.split(":");
    if (parts.length !== 2) return null;
    const [nomenclatureKey, categoryKey] = parts.map((s) => s.trim());
    if (!nomenclatureKey || !categoryKey) return null;
    return { nomenclatureKey, categoryKey };
  }
  if (entry.nomenclatureKey && entry.categoryKey) return entry;
  return null;
}

/**
 * Bulk-create one POLYGON annotation per zone detected by the « Auto » tool
 * (POLYGON_COLOR_DETECT, see utils/detectColorZones.js).
 *
 * Same batched pattern as useCreateAnnotationFromSurfaceDrop, for N zones:
 * every row is built in memory, then written in one transaction (one bulkAdd
 * per table) followed by a single annotations update.
 *
 * Input:
 *   {
 *     zones,          // [{ points: [{x, y}], cuts?: [{ points }] }], local
 *                     // map coords
 *     newAnnotation,  // draft (template fields, colours…)
 *   }
 * Returns the created annotations.
 */
export default function useCreateAnnotationsFromColorZones() {
  const dispatch = useDispatch();

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const baseMapIdSelected = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const listingIdSelected = useSelector((s) => s.listings.selectedListingId);
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);

  const baseMap = useMainBaseMap();

  return async ({ zones, newAnnotation }) => {
    const validZones = (zones ?? []).filter((z) => z?.points?.length >= 3);
    if (validZones.length === 0 || !baseMap) return [];

    const baseMapId = baseMap?.id ?? baseMapIdSelected;
    const { width, height } = baseMap?.getImageSize?.() ?? {
      width: 1,
      height: 1,
    };
    // a template-less draft (« Dessin » tool) carries no listing
    const listingId = isTemplatelessAnnotation(newAnnotation)
      ? null
      : (newAnnotation?.listingId ?? listingIdSelected);

    const pointRows = [];
    const toPointRefs = (points) =>
      points.map((pt) => {
        const id = nanoid();
        pointRows.push({
          id,
          x: pt.x / width,
          y: pt.y / height,
          baseMapId,
          projectId,
          ...(listingId ? { listingId } : {}),
        });
        return { id };
      });

    const annotations = validZones.map((zone) => {
      const cuts = (zone.cuts ?? [])
        .filter((cut) => cut?.points?.length >= 3)
        .map((cut) => ({ points: toPointRefs(cut.points) }));
      return {
        ...newAnnotation,
        id: nanoid(),
        baseMapId,
        projectId,
        listingId,
        ...(activeLayerId ? { layerId: activeLayerId } : {}),
        type: "POLYGON",
        points: toPointRefs(zone.points),
        cuts: cuts.length > 0 ? cuts : null,
        closeLine: true,
      };
    });

    // mapping categories of the template (single read)
    let mappingCategories = [];
    const annotationTemplateId = newAnnotation?.annotationTemplateId;
    if (annotationTemplateId && projectId) {
      try {
        const template = await db.annotationTemplates.get(annotationTemplateId);
        mappingCategories = (template?.mappingCategories ?? [])
          .map(parseMappingCategory)
          .filter(Boolean);
      } catch (e) {
        console.warn(
          "[useCreateAnnotationsFromColorZones] mapping categories read failed:",
          e
        );
      }
    }
    const mappingRels = annotations.flatMap((annotation) =>
      mappingCategories.map((mc) => ({
        id: nanoid(),
        annotationId: annotation.id,
        projectId,
        nomenclatureKey: mc.nomenclatureKey,
        categoryKey: mc.categoryKey,
        source: "annotationTemplate",
      }))
    );

    await db.transaction(
      "rw",
      [db.points, db.annotations, db.relAnnotationMappingCategory],
      async () => {
        await db.points.bulkAdd(pointRows);
        await db.annotations.bulkAdd(annotations);
        if (mappingRels.length) {
          await db.relAnnotationMappingCategory.bulkAdd(mappingRels);
        }
      }
    );

    dispatch(triggerAnnotationsUpdate());
    dispatch(triggerAnnotationTemplatesUpdate());

    return annotations;
  };
}
