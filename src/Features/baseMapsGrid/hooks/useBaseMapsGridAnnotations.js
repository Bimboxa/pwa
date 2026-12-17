import { useMemo } from "react";
import { useSelector } from "react-redux";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useMeshCellRelations from "Features/annotations/hooks/useMeshCellRelations";

const EMPTY = {};

// Annotations of the sheets displayed on the table, grouped by base map.
// Same context as the map editor the grid was opened from (mirrors the
// useAnnotationsV2 call of MainMapEditorV3: hidden listings, scope, baseMaps
// viewer split, "Maillage" toggle, annotations eye) — only the main-base-map
// filter is swapped for the ids of the sheets, loaded in ONE query.
// `ignoreHideAnnotations`: the annotations eye belongs to the MAIN base map —
// the base maps overlaid on it in the 2D editor have their own toggles.
// `filterByListingId` / `annotationIdSet`: the SCOPE module narrows the
// sheets to the listing selected in its panel (useScopeGridAnnotationsFilter).
// In that module the hidden listings passed below are inert (useAnnotationsV2
// drops `excludeListingsIds` under SCOPE): the Dessin eyes never narrow it.
// `direct` (Dessin module grid, selectBaseMapsGridDessin): EVERY annotation
// drawn on the sheets — the Dessin listing eyes, the template eyes and the
// solos are ignored (the folders hidden in the scope and the listings
// disabled in the scope stay out, useAnnotationsV2 applies them always).
export default function useBaseMapsGridAnnotations({
  baseMapIds,
  forViewerKey,
  ignoreHideAnnotations = false,
  direct = false,
  filterByListingId,
  annotationIdSet = null,
}) {
  // data

  const hiddenListingsIds = useSelector((s) => s.listings.hiddenListingsIds);
  const openedPanel = useSelector((s) => s.listings.openedPanel);
  const showAnnotationsInBaseMaps = useSelector(
    (s) => s.baseMapEditor.showAnnotations
  );
  const hideAnnotations = useSelector(
    (s) =>
      !ignoreHideAnnotations &&
      forViewerKey !== "BASE_MAPS" &&
      s.viewers.hideAnnotationsInViewer
  );
  const showMeshCells = useSelector((s) => s.annotations.showMeshCells);
  const { parentIdSet } = useMeshCellRelations();

  // helpers

  const isBaseMapsViewer = forViewerKey === "BASE_MAPS";
  const [firstId, ...otherIds] = baseMapIds ?? [];

  // main

  const annotations = useAnnotationsV2({
    caller: "useBaseMapsGridAnnotations",
    // BaseMaps module: nothing unless "Afficher les annotations" is ON.
    enabled:
      Boolean(firstId) &&
      !hideAnnotations &&
      !(isBaseMapsViewer && !showAnnotationsInBaseMaps),
    excludeListingsIds: direct ? undefined : hiddenListingsIds,
    keepHiddenTemplates: direct,
    ignoreSolo: direct,
    hideBaseMapAnnotations: openedPanel !== "BASE_MAP_DETAIL",
    // vectors imported with the base map (DXF / SVG), see the base maps list
    includeBaseMapVectors: true,
    filterByBaseMapId: firstId,
    extraBaseMapIds: otherIds,
    filterByListingId,
    filterBySelectedScope: true,
    sortByOrderIndex: true,
  });

  return useMemo(() => {
    if (!annotations?.length || hideAnnotations) return EMPTY;
    const ids = new Set(baseMapIds);
    const byBaseMapId = {};
    annotations.forEach((annotation) => {
      // temp annotations are appended whatever their base map
      if (!ids.has(annotation.baseMapId)) return;
      if (annotationIdSet && !annotationIdSet.has(annotation.id)) return;
      if (showMeshCells) {
        if (parentIdSet.has(annotation.id)) return;
      } else if (annotation.isMeshCell) return;
      if (!byBaseMapId[annotation.baseMapId]) {
        byBaseMapId[annotation.baseMapId] = [];
      }
      byBaseMapId[annotation.baseMapId].push(annotation);
    });
    return byBaseMapId;
    // baseMapIds: its content is tracked by the annotations query itself.
  }, [
    annotations,
    hideAnnotations,
    showMeshCells,
    parentIdSet,
    annotationIdSet,
  ]);
}
