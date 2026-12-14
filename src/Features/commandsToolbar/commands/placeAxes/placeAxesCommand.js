import IconPlaceAxesFrame from "Features/icons/IconPlaceAxesFrame";

import { setAxesPlacementModeActive } from "Features/threedEditor/threedEditorSlice";

import { EDITOR_3D } from "../../constants/commandEditors";
import { DRAW_IN_PROGRESS_REASON } from "../../utils/drawToolCommandState";

// « Orienter le repère » (3D): 2-click tool of Features/threedAxesPlacement —
// the 1st snapped click sets the frame origin, the in-scene axes then
// rotate live around their vertical axis towards the cursor and the 2nd
// click fixes the X axis direction. threedEditor mode toggle (the slice
// owns its mutual exclusion with the other 3D tools); the mode exits by
// itself on commit. A device preference, not a model edit: no read-only
// gating.
function isPlacingUserFrame(ctx) {
  return Boolean(ctx.axesPlacementModeActive) && !ctx.axesPlacementBlockId;
}

export default {
  key: "PLACE_AXES",
  usesSelection: false,
  label: "Orienter le repère",
  Icon: IconPlaceAxesFrame,
  editors: [EDITOR_3D],
  getState(ctx) {
    if (ctx.enabledDrawingMode) {
      return { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    // The same tool also places the local frame of a block (« Repère
    // local », BLOCK_LOCAL_FRAME): that run is not this command's.
    return { enabled: true, active: isPlacingUserFrame(ctx) };
  },
  run(ctx, { dispatch }) {
    dispatch(setAxesPlacementModeActive(!isPlacingUserFrame(ctx)));
  },
};
