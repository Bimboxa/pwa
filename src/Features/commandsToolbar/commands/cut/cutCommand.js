import IconOpeningRectangle from "Features/icons/IconOpeningRectangle";

import { EDITOR_2D } from "../../constants/commandEditors";
import createToolGroupCommand from "../../utils/createToolGroupCommand";
import {
  DRAW_IN_PROGRESS_REASON,
  getToolGroupState,
} from "../../utils/drawToolCommandState";

// « Ouverture » (O): openings in the annotations — variants CUT_CLICK,
// CUT_RECTANGLE, CUT_CIRCLE, CUT_POLYLINE(_SEGMENT), CUT_STRIP(_SEGMENT).
// 2D editor only: the opening tools are not wired in the 3D editor yet.
export default createToolGroupCommand({
  key: "CUT",
  // The cut targets the clicked annotation, but cutting is a natural next
  // step on a selected one: kept in the toolbar on a selection.
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Ouverture",
  Icon: IconOpeningRectangle,
  editors: [EDITOR_2D],
  hotkey: { key: "o" },
  getState(ctx) {
    // Fonds de plan module: the module has no drawing tools (its listings
    // popper is a legend), but a hole is cut in the selected offset zone
    // (Features/offsetZones) with this tool.
    if (ctx.viewerKey === "BASE_MAPS") {
      if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
      if (ctx.enabledDrawingMode) {
        return ctx.activeToolType === "CUT"
          ? { enabled: true, active: true }
          : { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
      }
      if (!ctx.selectedAnnotation?.isOffsetZone) {
        return { enabled: false, reason: "Sélectionnez une zone décalée" };
      }
      return { enabled: true };
    }
    return getToolGroupState(ctx, "CUT");
  },
});
