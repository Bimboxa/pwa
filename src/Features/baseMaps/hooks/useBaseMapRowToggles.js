import { useDispatch, useSelector } from "react-redux";

import {
  toggleBaseMapVisibleIn3d,
  setBaseMapAnnotationsModeIn3d,
} from "Features/threedEditor/threedEditorSlice";
import {
  toggleBaseMapVisibleIn2d,
  toggleBaseMapAnnotationsIn2d,
} from "Features/viewers/viewersSlice";
import { setElevationViewPinned } from "Features/baseMapTraces/baseMapTracesSlice";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import canTraceBaseMapIn2d from "Features/baseMapTraces/utils/canTraceBaseMapIn2d";
import { ANNOTATIONS_DISPLAY_MODE } from "Features/threedEditor/constants/annotationsDisplayModeIn3d";

import useMainBaseMapVisibilityToggles from "./useMainBaseMapVisibilityToggles";
import useBaseMapComponentToggles from "./useBaseMapComponentToggles";
import canOverlayBaseMapIn2d from "../js/canOverlayBaseMapIn2d";

// Display toggles of ONE base map, resolved against the editor actually
// displayed — the controls of its row in the base maps list
// (SectionBaseMapsList → RowBaseMapInList), shared with the edit toolbar of
// the selected base map (ToolbarEditBaseMap) so both drive the same state.
// `getRowToggles(map, count)` returns the descriptors rendered by
// ChipsBaseMapControls, each one null when it does not apply:
// - main base map: eye + badge = the DISPLAYED editor's main flags
//   (useMainBaseMapVisibilityToggles);
// - other base maps, 3D displayed: eye = visibleBaseMapIdsIn3d, badge =
//   annotationsModeByBaseMapIdIn3d (NONE ⇄ NORMAL);
// - other base maps, 2D displayed: eye / badge = the overlay on the main
//   base map (viewers.visibleBaseMapIdsIn2d / annotationsBaseMapIdsIn2d) for
//   the base maps that can be placed on it (parallel + calibrated), the
//   trace / plan footprints for a VERTICAL one on a HORIZONTAL main one;
//   no eye and a plain count otherwise;
// - « 3D » model, vectors, clipping plane + clip box: see
//   useBaseMapComponentToggles.
// BaseMaps module: no eye on the main row in 2D (the image is edited there),
// no badge unless the panel switch loads the annotations.
export default function useBaseMapRowToggles() {
  const dispatch = useDispatch();

  // data

  const mainBaseMap = useMainBaseMap();
  const {
    isThreedDisplayed,
    imageOn: mainImageOn,
    annotationsOn: mainAnnotationsOn,
    toggleImage: toggleMainImage,
    toggleAnnotations: toggleMainAnnotations,
  } = useMainBaseMapVisibilityToggles();
  const { getScanButton, getVectorButton, getClipButton, getClipBoxButton } =
    useBaseMapComponentToggles();

  const visibleIds = useSelector((s) => s.threedEditor.visibleBaseMapIdsIn3d);
  const annotationsModeByBaseMapId = useSelector(
    (s) => s.threedEditor.annotationsModeByBaseMapIdIn3d
  );
  const visibleIdsIn2d = useSelector((s) => s.viewers.visibleBaseMapIdsIn2d);
  const annotationsIdsIn2d = useSelector(
    (s) => s.viewers.annotationsBaseMapIdsIn2d
  );
  const elevationViewPinned = useSelector(
    (s) => s.baseMapTraces.elevationViewPinned
  );
  const isBaseMapsModule = useSelector(
    (s) => s.viewers.selectedViewerKey === "BASE_MAPS"
  );
  const showAnnotationsInBaseMaps = useSelector(
    (s) => s.baseMapEditor.showAnnotations
  );

  // helpers

  const showMainImageEye = !isBaseMapsModule || isThreedDisplayed;
  const hideAnnotationsBadge = isBaseMapsModule && !showAnnotationsInBaseMaps;
  const overlaysIn2d = !isThreedDisplayed;

  function getRowToggles(map, count = 0) {
    const isMain = map.id === mainBaseMap?.id;
    // Overlay on the main base map (2D): both scales are needed to place it,
    // and the base map must be parallel to the main one.
    const canOverlayIn2d =
      overlaysIn2d && canOverlayBaseMapIn2d(map, mainBaseMap);
    // VERTICAL base map on a HORIZONTAL main one: the eye shows its trace.
    const canTraceIn2d =
      overlaysIn2d && !isMain && canTraceBaseMapIn2d(map, mainBaseMap);

    const imageEye = isMain
      ? showMainImageEye
        ? { on: mainImageOn, onToggle: toggleMainImage }
        : null
      : isThreedDisplayed
        ? {
            on: visibleIds.includes(map.id),
            onToggle: () => dispatch(toggleBaseMapVisibleIn3d(map.id)),
          }
        : canOverlayIn2d || canTraceIn2d
          ? {
              on: visibleIdsIn2d.includes(map.id),
              onToggle: () => {
                // a trace switched on is shown: the traces only exist
                // while « Vue de l'élévation » is on
                if (
                  canTraceIn2d &&
                  !elevationViewPinned &&
                  !visibleIdsIn2d.includes(map.id)
                ) {
                  dispatch(setElevationViewPinned(true));
                }
                dispatch(toggleBaseMapVisibleIn2d(map.id));
              },
            }
          : null;

    const annotationsMode =
      annotationsModeByBaseMapId?.[map.id] ?? ANNOTATIONS_DISPLAY_MODE.NONE;
    const otherAnnotationsOn =
      annotationsMode !== ANNOTATIONS_DISPLAY_MODE.NONE;
    const annotationsBadge = hideAnnotationsBadge
      ? null
      : isMain
        ? { count, on: mainAnnotationsOn, onToggle: toggleMainAnnotations }
        : isThreedDisplayed
          ? {
              count,
              on: otherAnnotationsOn,
              onToggle: () =>
                dispatch(
                  setBaseMapAnnotationsModeIn3d({
                    baseMapId: map.id,
                    mode: otherAnnotationsOn
                      ? ANNOTATIONS_DISPLAY_MODE.NONE
                      : ANNOTATIONS_DISPLAY_MODE.NORMAL,
                  })
                ),
            }
          : // parallel base map: its annotations overlaid on the main
            // one; section (VERTICAL) base map: their plan footprints
            // (useSectionFootprintAnnotations)
            canOverlayIn2d || canTraceIn2d
            ? {
                count,
                on: annotationsIdsIn2d.includes(map.id),
                onToggle: () => dispatch(toggleBaseMapAnnotationsIn2d(map.id)),
              }
            : { count, on: false, onToggle: null };

    return {
      isMain,
      imageEye,
      annotationsBadge,
      scanButton: getScanButton(map),
      vectorButton: getVectorButton(map),
      clipButton: getClipButton(map),
      clipBoxButton: getClipBoxButton(map),
    };
  }

  return { getRowToggles, getScanButton, getVectorButton };
}
