import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";

import IconOffset from "Features/icons/IconOffset";
import { OFFSET_MODE } from "Features/offset/constants/offsetConstants";
import { resetOffsetSession } from "Features/offset/services/offsetSessionStore";

import { ALL_EDITORS } from "../../constants/commandEditors";
import {
  DRAW_IN_PROGRESS_REASON,
  TOOL_IN_PROGRESS_REASON,
  getDrawToolsGate,
} from "../../utils/drawToolCommandState";
import { LOADING_REASON } from "../../utils/selectionCommandState";

const PICK_IN_PROGRESS_REASON = "Un mode de sélection est déjà actif";

// « Offset » (2D and 3D editors — Features/offset): arms the OFFSET mode
// (mapEditor.enabledDrawingMode, toggle). A click picks the line / edge
// under the cursor — one segment, the continuous edges or every edge of the
// annotation (edge scope of the drawing helper, shared with the brush) —
// then the offset line follows the cursor (typed digits lock the distance)
// and a click creates it: a new line next to a standalone line; on a
// surface, inner lines toward the matter, or the new contour toward the
// void (the former contour stays as inner lines). No selection needed: the
// click picks. Once armed, clicking the button or W again leaves the mode.
export default {
  key: "OFFSET",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Offset",
  Icon: IconOffset,
  editors: ALL_EDITORS,
  hotkey: { key: "w", plainOnly: true },
  getState(ctx) {
    if (ctx.enabledDrawingMode === OFFSET_MODE) {
      return { enabled: true, active: true };
    }
    const gate = getDrawToolsGate(ctx);
    if (gate) return gate;
    if (ctx.enabledDrawingMode) {
      return { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    if (ctx.activeThreedTool) {
      return { enabled: false, reason: TOOL_IN_PROGRESS_REASON };
    }
    if (ctx.subtractPickAnnotationId || ctx.sweepProfileAnnotationId) {
      return { enabled: false, reason: PICK_IN_PROGRESS_REASON };
    }
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    if (ctx.annotationsLoading) {
      return { enabled: false, reason: LOADING_REASON };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    // Arming or leaving the command always starts from a blank session: the
    // typed distance only lives from one offset to the next WHILE armed.
    resetOffsetSession();
    dispatch(
      setEnabledDrawingMode(
        ctx.enabledDrawingMode === OFFSET_MODE ? null : OFFSET_MODE
      )
    );
  },
};
