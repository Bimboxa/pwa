import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";
import { setReferencePointPlacementModeActive } from "Features/threedEditor/threedEditorSlice";
import { setReferencePointsVisible } from "../referencePointsSlice";

import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

import { REFERENCE_POINT_DRAWING_MODE } from "../constants/referencePoints";

// Arms the placement tool in the displayed editor. Each click then creates a
// reference point; the tool stays armed until Escape / a second click on the
// command. Placing points turns their display on.
// - 2D editor: a one-click drawing mode of InteractionLayer (its snaps and
//   grid apply), committed by MainMapEditorV3 — no annotation draft.
// - 3D editor: the threedEditor.referencePointPlacementMode tool mode.
export function startReferencePointPlacement(dispatch, { threed }) {
  dispatch(setReferencePointsVisible(true));
  if (threed) {
    dispatch(setReferencePointPlacementModeActive(true));
    return;
  }
  dispatch(setNewAnnotation({}));
  dispatch(setEnabledDrawingMode(REFERENCE_POINT_DRAWING_MODE));
}

// Disarms the tool in BOTH editors: the 2D drawing mode survives a switch to
// the 3D editor (and the other way round), the button must still turn it off.
export function stopReferencePointPlacement(dispatch, state) {
  if (state.threedEditor.referencePointPlacementMode.active) {
    dispatch(setReferencePointPlacementModeActive(false));
  }
  if (state.mapEditor.enabledDrawingMode === REFERENCE_POINT_DRAWING_MODE) {
    dispatch(setEnabledDrawingMode(null));
  }
}

// Whether the placement tool is armed (in either editor).
export function selectReferencePointPlacementActive(state) {
  return (
    Boolean(state.threedEditor.referencePointPlacementMode.active) ||
    state.mapEditor.enabledDrawingMode === REFERENCE_POINT_DRAWING_MODE
  );
}

// Whether the 3D placement tool is armed AND the 3D editor is shown: the
// drawing helper (popper / Dessin panel) then shows its own body
// (SectionReferencePointPlacementHelper), in every module.
export function selectIsReferencePointPlacementThreedActive(state) {
  return (
    Boolean(state.threedEditor.referencePointPlacementMode.active) &&
    isThreedFamilyViewerKey(selectEffectiveViewerKey(state))
  );
}
