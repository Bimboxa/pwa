import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";
import { selectSelectedItems } from "Features/selection/selectionSlice";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";

import getEntityWithImagesAsync from "Features/entities/services/getEntityWithImagesAsync";

import {
  isTemplatelessAnnotation,
  TEMPLATELESS_LABEL,
} from "Features/annotations/utils/templatelessAnnotations";

import db from "App/db/db";
import useAnnotationsV2 from "./useAnnotationsV2";
import { useOverlayFootprints } from "Features/baseMapOverlays/services/overlayFootprintsStore";

export default function useSelectedAnnotation() {
  // options

  // data

  // withForeignFootprints / withRevolutionFootprints: a footprint (subtraction
  // target hosted by another base map, plan footprint of a revolved
  // annotation) is selectable on the plan, so the toolbar must be able to
  // resolve it — otherwise selecting one shows no toolbar at all.
  const annotations = useAnnotationsV2({
    caller: "useSelectedAnnotation",
    withForeignFootprints: true,
    withRevolutionFootprints: true,
    // Section marks are selectable in the Fonds de plan and Dessin modules
    // (the hook drops them in every other module).
    includeBaseMapLinks: true,
  })

  // const selectedNode = useSelector((s) => s.mapEditor.selectedNode); // Removed
  const selectedItems = useSelector(selectSelectedItems);
  const selectedItem = selectedItems[0];

  const _selectedAnnotationId = useSelector(
    (s) => s.annotations.selectedAnnotationId
  );

  const annotationTemplates = useAnnotationTemplates();

  // helper

  let selectedAnnotationId = _selectedAnnotationId;
  // If we have a selected item in the new slice, prioritize it
  if (selectedItem?.type === "ANNOTATION_LABEL") {
    // A selected label resolves to its parent annotation.
    selectedAnnotationId = selectedItem.annotationId;
  } else if (selectedItem?.nodeType === "ANNOTATION") {
    selectedAnnotationId = selectedItem.nodeId;
  } else if (selectedItem?.context === "BG_IMAGE") {
    // Handle other types if they map to annotations
    selectedAnnotationId = selectedItem.nodeId;
  }

  // A selected label ("label::<id>") resolves to its annotation, so the
  // properties panel shows the annotation (Etiquette tab opened by the
  // selection reducer).
  if (selectedAnnotationId?.startsWith?.("label::")) {
    selectedAnnotationId = selectedAnnotationId.replace("label::", "");
  }

  // existing fallback or logic


  // main
  // let annotation = useLiveQuery(async () => {
  //   if (!selectedAnnotationId) return null;
  //   let _annotation = await db.annotations.get(selectedAnnotationId);
  //   if (!_annotation) return null;

  //   // entity
  //   if (_annotation.entityId) {
  //     const listing = await db.listings.get(_annotation.listingId);
  //     if (listing) {
  //       const table = listing.table;

  //       let _entity = await db[table].get(_annotation.entityId);
  //       if (_entity) {
  //         const { entityWithImages, hasImages } =
  //           await getEntityWithImagesAsync(_entity);
  //         _annotation.entity = entityWithImages;
  //       }
  //     }
  //   }

  //   return _annotation;
  // }, [annotationsUpdatedAt, selectedAnnotationId]);

  // "overlay::" footprints (annotations of the other base maps displayed on
  // the main one) are synthesized by the 2D editor, not by the query.
  const overlayFootprints = useOverlayFootprints();

  let annotation =
    annotations?.find(a => a.id === selectedAnnotationId) ??
    overlayFootprints.find(a => a.id === selectedAnnotationId)

  // template

  let template = annotationTemplates?.find(
    (t) => t.id === annotation?.annotationTemplateId
  );

  // No annotation resolved for the selected id (e.g. just deleted, or not yet
  // loaded): return null so the toolbar hides instead of rendering a hollow
  // "-?" row that looks like a corrupted annotation.
  if (!annotation) return null;

  if (!annotation.isBaseMapAnnotation) {
    annotation = { ...annotation, templateLabel: template?.label || (isTemplatelessAnnotation(annotation) ? TEMPLATELESS_LABEL : "-?"), annotationTemplate: template };
  }

  // return

  return annotation;
}
