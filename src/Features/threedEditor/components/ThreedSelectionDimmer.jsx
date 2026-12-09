import { useCallback, useEffect, useRef } from "react";
import { useSelector } from "react-redux";

import { getSelectedAnnotationIds } from "Features/annotations/utils/annotationLabelSelection";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import { selectBaseMapsGridDessinOpen } from "Features/baseMapsGrid/utils/selectBaseMapsGridDessin";
import { isBaseMapAnnotationsOnIn3d } from "Features/baseMapsGrid3d/utils/baseMapImageEyeIn3d";
import applyAnnotationMaterialState, {
  STATE_DIM,
  STATE_NONE,
  STATE_SOLO_TRANSPARENT,
  STATE_SOLO_WIREFRAME,
} from "Features/threedEditor/js/utilsAnnotationsManager/applyAnnotationMaterialState";
import { SOLO_DIM_STYLE } from "Features/annotations/constants/soloDimStyle";
import { selectOtherBaseMapsGreyed } from "Features/viewers/utils/selectOtherBaseMapsGreyed";

// Owns the selection-driven dim state for the 3D viewer. Lives as a child of
// MainThreedEditor so that re-renders triggered by selection changes do NOT
// re-render MainThreedEditor itself — re-rendering the parent re-fires
// `useAutoLoadAnnotationsInThreedEditor` which destroys + recreates every
// annotation object (same trap as ThreedHoverTooltip).
//
// State machine per annotation (selection wins over hover — selected
// annotations always show their original material, even while hovered):
//   - in selection                             → STATE_NONE  (original)
//   - hovered (and not selected)               → STATE_NONE  (original — the
//     hover highlight is the face-level stipple overlay, not a recolor)
//   - Dessin module's base maps grid displayed: badge of the base map off
//     (hideMainBaseMapAnnotationsIn3d / mode NONE)
//                                              → STATE_DIM   (greyed on the
//     table instead of absent — the display filters are ignored there,
//     only the selection dims the rest)
//   - Dessin module, bottom bar « other base maps greyed » on, annotation of
//     a base map other than the main one       → STATE_DIM
//   - dimmed by solo (not in the soloed set)   → STATE_SOLO_TRANSPARENT (light
//     grey, translucent) or STATE_SOLO_WIREFRAME (light grey edges only) per
//     the solo style of the bottom bar (viewers.soloDimStyle — HIDDEN ones
//     are not loaded)
//   - selection non-empty (and not selected)   → STATE_DIM   (grey, opacity 0.6)
//     — except while the vertex offset mode is active (snap targets)
//   - otherwise                                → STATE_NONE  (original)
//
// `hoveredIdRef` is read at the moment we apply state so the dimmer doesn't
// fight with the inline hover handler in MainThreedEditor.

export default function ThreedSelectionDimmer({
  threedEditorRef,
  hoveredIdRef,
}) {
  const selectedItems = useSelector((s) => s.selection.selectedItems);
  const annotationsModeByBaseMapId = useSelector(
    (s) => s.threedEditor.annotationsModeByBaseMapIdIn3d
  );
  const mainBaseMap = useMainBaseMap();
  const mainBaseMapId = mainBaseMap?.id ?? null;
  // Dessin module's base maps grid: the annotations badge of a sheet greys
  // its annotations (main base map: hideMainBaseMapAnnotationsIn3d).
  const dessinGridOpen = useSelector(selectBaseMapsGridDessinOpen);
  const hideMainAnnotations = useSelector(
    (s) => s.threedEditor.hideMainBaseMapAnnotationsIn3d
  );
  const dessinGridOpenRef = useRef(dessinGridOpen);
  dessinGridOpenRef.current = dessinGridOpen;
  const hideMainAnnotationsRef = useRef(hideMainAnnotations);
  hideMainAnnotationsRef.current = hideMainAnnotations;
  // Bumped after every annotations load (useAutoLoadAnnotationsInThreedEditor):
  // a solo toggle rebuilds the annotations it leaves out (`soloDimmed`).
  const annotationsLoadTick = useSelector(
    (s) => s.threedEditor.annotationsLoadTick
  );
  // Vertex offset mode (« Déplacer » on a selected face): the moved vertex
  // levels on the vertices / edges of the OTHER annotations, which must stay
  // readable to aim at — the selection-driven dim is suspended meanwhile.
  const vertexOffsetActive = useSelector(
    (s) => s.threedEditor.vertexOffsetMode.active
  );
  const vertexOffsetActiveRef = useRef(vertexOffsetActive);
  vertexOffsetActiveRef.current = vertexOffsetActive;
  // Look of the annotations left out of a solo (ButtonSoloDimStyle).
  const soloDimStyle = useSelector((s) => s.viewers.soloDimStyle);
  const soloDimStyleRef = useRef(soloDimStyle);
  soloDimStyleRef.current = soloDimStyle;
  // Dessin module, bottom bar toggle: the annotations of the OTHER base maps
  // are greyed (ButtonToggleOtherBaseMapsGreyed).
  const greyOtherBaseMaps = useSelector(selectOtherBaseMapsGreyed);
  const greyOtherBaseMapsRef = useRef(greyOtherBaseMaps);
  greyOtherBaseMapsRef.current = greyOtherBaseMaps;

  const selectedIdsRef = useRef([]);
  selectedIdsRef.current = getSelectedAnnotationIds(selectedItems);

  // Maille (MESH3D) selections dim annotations too — same "everything
  // translucent except the selection" mechanism as annotation selections.
  const hasSelectionRef = useRef(false);
  hasSelectionRef.current =
    selectedIdsRef.current.length > 0 ||
    selectedItems.some((i) => i.type === "NODE" && i.nodeType === "MESH3D");

  // Read latest per-basemap modes / main id at apply time so the
  // subscribe-on-ready path (async GLB loads) also picks up current settings.
  const annotationsModeRef = useRef(annotationsModeByBaseMapId);
  annotationsModeRef.current = annotationsModeByBaseMapId;
  const mainBaseMapIdRef = useRef(mainBaseMapId);
  mainBaseMapIdRef.current = mainBaseMapId;

  const computeAndApply = useCallback(
    (id) => {
      const editor = threedEditorRef.current;
      if (!editor) return;
      const manager = editor.sceneManager?.annotationsManager;
      if (!manager) return;
      const obj = manager.annotationsObjectsMap?.[id];
      if (!obj) return;
      const selectedIds = selectedIdsRef.current;
      const hoveredId = hoveredIdRef?.current ?? null;

      // Annotations belonging to a non-main basemap set to "DIMMED" render
      // grey-translucent regardless of the current selection.
      const bmId = obj.userData?.baseMapId ?? null;
      const isMain = bmId === mainBaseMapIdRef.current;
      const mode = isMain
        ? "NORMAL"
        : (annotationsModeRef.current?.[bmId] ?? "NONE");

      // Solo (3D): non-soloed annotations are tagged `soloDimmed` by
      // useAnnotationsV2 (which the 3D viewer keeps instead of hiding them) so
      // the soloed template stays in its original material and the rest go
      // translucent.
      const isSoloDimmed = obj.userData?.soloDimmed === true;

      // An annotation generated by a system instance (Features/systems)
      // carries its SOURCE id as nodeId: it follows the selection / hover of
      // the instance.
      const nodeId = obj.userData?.nodeId ?? id;

      let state;
      if (selectedIds.includes(id) || selectedIds.includes(nodeId))
        state = STATE_NONE;
      else if (id === hoveredId || nodeId === hoveredId) state = STATE_NONE;
      else if (dessinGridOpenRef.current) {
        const badgeOn = isBaseMapAnnotationsOnIn3d({
          threedEditor: {
            hideMainBaseMapAnnotationsIn3d: hideMainAnnotationsRef.current,
            annotationsModeByBaseMapIdIn3d: annotationsModeRef.current,
          },
          mainBaseMapId: mainBaseMapIdRef.current,
          baseMapId: bmId,
        });
        if (!badgeOn) state = STATE_DIM;
        else if (hasSelectionRef.current && !vertexOffsetActiveRef.current)
          state = STATE_DIM;
        else state = STATE_NONE;
      } else if (!isMain && mode === "DIMMED") state = STATE_DIM;
      else if (
        !isMain &&
        bmId &&
        mainBaseMapIdRef.current &&
        greyOtherBaseMapsRef.current
      )
        state = STATE_DIM;
      else if (isSoloDimmed)
        state =
          soloDimStyleRef.current === SOLO_DIM_STYLE.WIREFRAME
            ? STATE_SOLO_WIREFRAME
            : STATE_SOLO_TRANSPARENT;
      else if (hasSelectionRef.current && !vertexOffsetActiveRef.current)
        state = STATE_DIM;
      else state = STATE_NONE;
      applyAnnotationMaterialState(obj, state);
    },
    [threedEditorRef, hoveredIdRef]
  );

  // Apply state to every existing annotation when the selection — or the
  // per-basemap annotation mode / main basemap — changes, and after every
  // annotations load: the objects a solo toggle just rebuilt get their dim
  // here even when the ready subscription below missed them (editor not
  // created yet when this component mounted).
  useEffect(() => {
    const editor = threedEditorRef.current;
    if (!editor) return;
    const manager = editor.sceneManager?.annotationsManager;
    if (!manager) return;
    const ids = Object.keys(manager.annotationsObjectsMap || {});
    ids.forEach(computeAndApply);
    editor.renderScene?.();
  }, [
    selectedItems,
    annotationsModeByBaseMapId,
    mainBaseMapId,
    annotationsLoadTick,
    vertexOffsetActive,
    dessinGridOpen,
    hideMainAnnotations,
    soloDimStyle,
    greyOtherBaseMaps,
    computeAndApply,
    threedEditorRef,
  ]);

  // Re-apply state to annotations whose 3D object is (re)created or finishes
  // its async GLB load. Without this, GLBs that load after a selection change
  // would render with their original material instead of dim. The callback
  // receives the ready ids as a batch (one full render per batch, not per
  // annotation) — coalesced so async completions in one frame draw once.
  useEffect(() => {
    const editor = threedEditorRef.current;
    if (!editor) return;
    const manager = editor.sceneManager?.annotationsManager;
    if (!manager?.subscribeAnnotationReady) return;
    return manager.subscribeAnnotationReady((ids) => {
      ids.forEach(computeAndApply);
      editor.requestRender?.();
    });
  }, [computeAndApply, threedEditorRef]);

  return null;
}
