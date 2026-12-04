import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setBaseMapPointHeightPick } from "Features/baseMaps/baseMapsSlice";
import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";
import { setBaseMapPointHeightModeActive } from "Features/threedEditor/threedEditorSlice";

import { BASE_MAP_POINT_HEIGHT_DRAWING_MODE } from "../constants/baseMapPointHeight";

// Arms the pick of a base map point in the displayed editor. The click opens
// DialogBaseMapPointHeight (absolute altitude of the point); the tool stays
// armed until the altitude is saved, Escape, or a second click on the command.
// - 2D editor: a one-click drawing mode of InteractionLayer (its cursor, snaps
//   and grid apply), committed by MainMapEditorV3 — no annotation draft.
// - 3D editor: the threedEditor.baseMapPointHeightMode tool mode.
export function startBaseMapPointHeightPicking(dispatch, { threed }) {
  if (threed) {
    dispatch(setBaseMapPointHeightModeActive(true));
    return;
  }
  dispatch(setNewAnnotation({}));
  dispatch(setEnabledDrawingMode(BASE_MAP_POINT_HEIGHT_DRAWING_MODE));
}

// Disarms the tool in BOTH editors (the 2D drawing mode survives a switch to
// the 3D editor, and the other way round) and drops the pending pick.
export function stopBaseMapPointHeightPicking(dispatch, state) {
  if (state.threedEditor.baseMapPointHeightMode.active) {
    dispatch(setBaseMapPointHeightModeActive(false));
  }
  if (
    state.mapEditor.enabledDrawingMode === BASE_MAP_POINT_HEIGHT_DRAWING_MODE
  ) {
    dispatch(setEnabledDrawingMode(null));
  }
  if (state.baseMaps.baseMapPointHeightPick) {
    dispatch(setBaseMapPointHeightPick(null));
  }
}

// Whether the tool is armed (in either editor).
export function selectBaseMapPointHeightPickingActive(state) {
  return (
    Boolean(state.threedEditor.baseMapPointHeightMode.active) ||
    state.mapEditor.enabledDrawingMode === BASE_MAP_POINT_HEIGHT_DRAWING_MODE
  );
}
