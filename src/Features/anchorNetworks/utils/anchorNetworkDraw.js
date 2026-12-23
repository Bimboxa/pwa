import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import {
  setEnabledDrawingMode,
  setSmartDetectEnabled,
} from "Features/mapEditor/mapEditorSlice";
import { setAnchorNetworksVisible } from "../anchorNetworksSlice";

import { ANCHOR_NETWORK_STYLE } from "../constants/anchorNetworks";

// Drawing of an anchor network: it rides the click-by-click polyline draw of
// the 2D editor (same snaps, axis locks, Shift, Backspace, double click /
// Enter to end) with a draft flagged `isAnchorNetwork`. MainMapEditorV3
// routes the commit of that draft to useCommitAnchorNetwork2d — no
// annotation is created.
const DRAWING_MODE = "POLYLINE_CLICK";

export function isAnchorNetworkDraft(newAnnotation) {
  return Boolean(newAnnotation?.isAnchorNetwork);
}

export function buildAnchorNetworkDraft() {
  return {
    type: "POLYLINE",
    isAnchorNetwork: true,
    strokeColor: ANCHOR_NETWORK_STYLE.color,
  };
}

/** Arms the drawing of a new anchor network on the current base map. */
export function startDrawAnchorNetwork(dispatch) {
  // A network drawn while they are hidden would vanish at commit.
  dispatch(setAnchorNetworksVisible(true));
  dispatch(setNewAnnotation(buildAnchorNetworkDraft()));
  dispatch(setEnabledDrawingMode(DRAWING_MODE));
  // Anchor points are placed by hand: never glued on the detected segments.
  dispatch(setSmartDetectEnabled(false));
}

/** Disarms the anchor network draw. */
export function stopDrawAnchorNetwork(dispatch) {
  dispatch(setEnabledDrawingMode(null));
  dispatch(setNewAnnotation({}));
}
