import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "../annotationsSlice";

import db from "App/db/db";
import collectBaseMapLinkCloneIds from "Features/baseMapLinks/services/collectBaseMapLinkCloneIds";
import collectPathArrayChildren from "Features/pathArray/services/collectPathArrayChildren";
import collectSystemChildren from "Features/systems/services/collectSystemChildren";
import collectComponentChildren from "Features/annotationComponents/services/collectComponentChildren";
import {
  collectNomenclatureItemsToDelete,
  collectNomenclatureRowRemovals,
} from "Features/annotationNomenclatures/services/nomenclatureRows";

export default function useDeleteAnnotation() {
  const dispatch = useDispatch();

  return async (annotationId) => {
    if (annotationId) {
      const annotation = await db.annotations.get(annotationId);
      if (!annotation) {
        console.warn("Annotation not found for deletion:", annotationId);
        return;
      }

      // Check if this annotation is a cutHost (either directly or from template)
      let annotationTemplateCutHost = false;
      if (annotation?.annotationTemplateId) {
        const annotationTemplate = await db.annotationTemplates.get(
          annotation.annotationTemplateId
        );
        annotationTemplateCutHost = annotationTemplate?.cutHost === true;
      }
      const isCutHost = annotation?.cutHost === true || annotationTemplateCutHost;

      console.log("[useDeleteAnnotation] deleting annotation", {
        annotationId,
        isCutHost,
        cutHost: annotation?.cutHost,
        annotationTemplateCutHost,
        baseMapId: annotation?.baseMapId,
      });

      // If this is a cutHost, remove all cuts that reference it
      if (isCutHost && annotation?.baseMapId) {
        // Find all annotations on the same baseMap that might have cuts
        const allAnnotations = await db.annotations
          .where("baseMapId")
          .equals(annotation.baseMapId)
          .toArray();

        console.log("[useDeleteAnnotation] found annotations on baseMap", allAnnotations.length);

        // Find annotations with cuts that reference this cutHost
        let updatedCount = 0;
        for (const ann of allAnnotations) {
          if (ann.cuts && Array.isArray(ann.cuts) && ann.cuts.length > 0) {
            const cutsBefore = ann.cuts.length;
            // Remove cuts that reference this cutHost
            const updatedCuts = ann.cuts.filter(
              (cut) => cut.cutHostId !== annotationId
            );

            // Only update if cuts were removed
            if (updatedCuts.length !== ann.cuts.length) {
              await db.annotations.update(ann.id, {
                cuts: updatedCuts.length > 0 ? updatedCuts : undefined,
              });
              updatedCount++;
              console.log("[useDeleteAnnotation] removed cuts from annotation", {
                annotationId: ann.id,
                cutsBefore,
                cutsAfter: updatedCuts.length,
              });
            }
          }
        }
        console.log("[useDeleteAnnotation] updated", updatedCount, "annotations with cuts");
      }

      if (annotation?.listingId && !annotation.isBaseMapAnnotation) {
        const _listing = await db.listings.get(annotation.listingId);
        if (_listing?.sortedAnnotationIds) {
          const updates = {
            sortedAnnotationIds: _listing.sortedAnnotationIds.filter(
              (id) => id !== annotationId
            ),
          };
          await db.listings.update(annotation.listingId, updates);
        }
      } else {
        console.warn("debug_3110_annotation_no_listing", annotation);
      }
      // BASE_MAP_LINK source mark: its clones (on elevations) go with it.
      if (annotation?.type === "BASE_MAP_LINK") {
        const cloneIds = await collectBaseMapLinkCloneIds([annotationId]);
        for (const cloneId of cloneIds) await db.annotations.delete(cloneId);
      }
      // Path array source (« Calepinage »): its generated elements go with it.
      if (annotation?.pathArray) {
        const children = await collectPathArrayChildren({
          sourceIds: [annotationId],
          projectId: annotation.projectId,
        });
        if (children.length > 0)
          await db.annotations.bulkDelete(children.map((c) => c.id));
      }
      // System source (Features/systems): its generated annotations go with it.
      if (annotation?.systemApplied) {
        const children = await collectSystemChildren({
          sourceIds: [annotationId],
          projectId: annotation.projectId,
        });
        if (children.length > 0)
          await db.annotations.bulkDelete(children.map((c) => c.id));
      }
      // Component source (Features/annotationComponents): its children go
      // with it (their points are those of the source, deleted below).
      if (annotation?.componentApplied) {
        const children = await collectComponentChildren({
          sourceIds: [annotationId],
          projectId: annotation.projectId,
        });
        if (children.length > 0)
          await db.annotations.bulkDelete(children.map((c) => c.id));
      }
      // Nomenclature items (Features/annotationNomenclatures): the items of
      // a deleted nomenclature and the items pointing at the annotation go
      // with it.
      if (annotation) {
        const items = await collectNomenclatureItemsToDelete({
          annotations: [annotation],
        });
        // a row of a nomenclature goes with its last item
        const rowRemovals = await collectNomenclatureRowRemovals({
          annotations: [annotation, ...items],
        });
        for (const u of rowRemovals)
          await db.annotations.update(u.id, u.changes);
        if (items.length > 0)
          await db.annotations.bulkDelete(items.map((item) => item.id));
      }
      await db.annotations.delete(annotationId);
      console.log("[useDeleteAnnotation] deleted annotation", annotationId);
      dispatch(triggerAnnotationsUpdate());
    }

  };
}
