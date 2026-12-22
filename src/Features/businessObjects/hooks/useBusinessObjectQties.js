import { useMemo } from "react";
import { useSelector } from "react-redux";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useRelsBusinessObjectAnnotation from "./useRelsBusinessObjectAnnotation";
import useBusinessObjects from "./useBusinessObjects";
import useBusinessObjectPartLinks from "./useBusinessObjectPartLinks";
import usePaintedPartsQties from "Features/meshPaint/hooks/usePaintedPartsQties";
import useAnnotationGroups from "Features/annotationGroups/hooks/useAnnotationGroups";
import useDisplayedAnnotationsBaseMapIds from "Features/popperMapListings/hooks/useDisplayedAnnotationsBaseMapIds";

import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

import computeBusinessObjectQties from "../utils/computeBusinessObjectQties";
import computeBusinessObjectQtiesByAnnotationListing from "../utils/computeBusinessObjectQtiesByAnnotationListing";

// Rolled-up quantities of every business object of a listing, from its linked
// annotations, over the whole scope. The rollup rule itself lives in
// computeBusinessObjectQties (shared with the SCOPE module recap, which feeds
// it one base map's annotations at a time).
// The objects are loaded for their custom quantity formulas per annotation
// template (businessObject.qtyFormulas).
// Returns {qtiesByObjectId: {count, length, surface}, annotationsByObjectId,
// mainRelsByObjectId, mainAnnotationsByObjectId, paintedPartsByObjectId,
// qtiesByGroupKeyByObjectId (objects flagged splitByGroup: their quantities
// per annotation group — Features/annotationGroups)} —
// mainRels / mainAnnotations hold the object's MAIN annotations (rels flagged
// isMain, one per base map), paintedPartsByObjectId the parts painted with
// the templates linked to the object as a whole.
// `filterByDisplayedBaseMaps` (trees shown beside the editors): the
// quantities and the linked annotations are narrowed with the rule of the
// Dessin popper's annotation counters — the base maps whose annotations
// badge is on in the base maps list: the main one under its own badge, the
// other base maps whose annotations the displayed editor shows (2D overlays
// with their badge on, 3D base maps with a display mode:
// useDisplayedAnnotationsBaseMapIds). The MAIN annotations stay those of the
// whole scope — they locate the object on every base map.
// `filterByBaseMapIds` (array): same narrowing on the base maps the host
// resolved itself (the popper's quantities base maps, whose rule also knows
// the SCOPE grid) — wins over `filterByDisplayedBaseMaps`.
// `splitByAnnotationListing` (« Ventiler par liste d'annotations » of the
// listing): also returns qtiesByAnnotationListingKey, the same quantities
// computed per annotation listing feeding the objects
// (computeBusinessObjectQtiesByAnnotationListing), over the same base maps.
// `enabled: false` skips the annotations and part links queries (hosts
// mounted without a listing).
export default function useBusinessObjectQties({
  listingId,
  filterByDisplayedBaseMaps = false,
  filterByBaseMapIds = null,
  splitByAnnotationListing = false,
  enabled = true,
} = {}) {
  // data

  const baseMap = useMainBaseMap();
  const isEditor2d = useSelector(
    (s) => !isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );
  const { displayedBaseMapIds } = useDisplayedAnnotationsBaseMapIds({
    baseMap,
    isDessin2d: isEditor2d,
  });

  const { value: rels } = useRelsBusinessObjectAnnotation({ listingId });
  const { value: businessObjects } = useBusinessObjects({ listingId });
  // "Lien par partie": measured faces / edges linked to the objects
  const partLinks = useBusinessObjectPartLinks({ listingId, enabled });

  const annotations = useAnnotationsV2({
    caller: "useBusinessObjectQties",
    enabled,
    withQties: true,
    ignoreSolo: true,
    keepHiddenTemplates: true,
    filterBySelectedScope: true,
  });

  // parts painted with the templates ("Pinceau"): they feed the objects
  // linked to those templates as a whole — same scope as the annotations
  const { parts: paintedParts } = usePaintedPartsQties({
    enabled,
    keepHiddenTemplates: true,
    filterBySelectedScope: true,
  });

  // groups of the scope ("Décomposer par groupe" breakdown of the objects
  // flagged splitByGroup — qtiesByGroupKeyByObjectId)
  const annotationGroups = useAnnotationGroups({ enabled });

  // main

  return useMemo(() => {
    const scopeInput = {
      rels,
      annotations,
      businessObjects,
      partLinks,
      paintedParts,
      annotationGroups,
    };
    const withAnnotationListings = (input) =>
      splitByAnnotationListing
        ? {
            qtiesByAnnotationListingKey:
              computeBusinessObjectQtiesByAnnotationListing(input),
          }
        : null;
    const scopeQties = computeBusinessObjectQties(scopeInput);
    if (!filterByDisplayedBaseMaps && !filterByBaseMapIds)
      return { ...scopeQties, ...withAnnotationListings(scopeInput) };
    const baseMapIdSet = new Set(filterByBaseMapIds ?? displayedBaseMapIds);
    const baseMapInput = {
      ...scopeInput,
      annotations: (annotations ?? []).filter(
        (annotation) =>
          annotation.baseMapId && baseMapIdSet.has(annotation.baseMapId)
      ),
      paintedParts: paintedParts.filter(
        (part) => part.baseMapId && baseMapIdSet.has(part.baseMapId)
      ),
    };
    const baseMapQties = computeBusinessObjectQties(baseMapInput);
    return {
      ...baseMapQties,
      ...withAnnotationListings(baseMapInput),
      mainRelsByObjectId: scopeQties.mainRelsByObjectId,
      mainAnnotationsByObjectId: scopeQties.mainAnnotationsByObjectId,
    };
  }, [
    rels,
    annotations,
    businessObjects,
    partLinks,
    paintedParts,
    annotationGroups,
    filterByDisplayedBaseMaps,
    filterByBaseMapIds,
    displayedBaseMapIds,
    splitByAnnotationListing,
  ]);
}
