import Create from "@mui/icons-material/Create";

import { PENCIL_LABEL } from "Features/pencil/constants/pencilTools";
import startPencilDraw from "Features/pencil/utils/startPencilDraw";

import { EDITOR_2D } from "../../constants/commandEditors";
import {
  DRAW_IN_PROGRESS_REASON,
  TOOL_IN_PROGRESS_REASON,
  getDrawToolsGate,
} from "../../utils/drawToolCommandState";

// « Crayon » (hotkey D, 2D editor): drawn like a templateless line; the
// commit turns it into inner lines of the surface underneath, a templateless
// line, or a templateless surface when closed (Features/pencil).
export default {
  key: "DRAW_PENCIL",
  usesSelection: false,
  label: PENCIL_LABEL,
  Icon: Create,
  editors: [EDITOR_2D],
  hotkey: { key: "d" },
  getState(ctx) {
    if (ctx.viewerKey !== "MAP") {
      return { enabled: false, reason: "Réservé au module Dessin" };
    }
    const gate = getDrawToolsGate(ctx);
    if (gate) return gate;
    if (ctx.viewerMode) return { enabled: false, reason: ctx.readOnlyReason };
    if (ctx.interactionMode !== "DRAW" && ctx.interactionMode != null) {
      return { enabled: false, reason: "Disponible en mode Dessin" };
    }
    if (!ctx.selectedScopeId) {
      return { enabled: false, reason: "Sélectionnez un plan de repérage" };
    }
    if (ctx.enabledDrawingMode) {
      return ctx.isPencilDraft
        ? { enabled: true, active: true }
        : { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    if (ctx.activeThreedTool) {
      return { enabled: false, reason: TOOL_IN_PROGRESS_REASON };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch, store }) {
    startPencilDraw(dispatch, store.getState());
  },
};
