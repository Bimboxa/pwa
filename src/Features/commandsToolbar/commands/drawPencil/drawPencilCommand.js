import Create from "@mui/icons-material/Create";

import { PENCIL_LABEL } from "Features/pencil/constants/pencilTools";
import startPencilDraw from "Features/pencil/utils/startPencilDraw";

import { ALL_EDITORS } from "../../constants/commandEditors";
import {
  DRAW_IN_PROGRESS_REASON,
  TOOL_IN_PROGRESS_REASON,
  getDrawToolsGate,
} from "../../utils/drawToolCommandState";

// « Crayon » (hotkey D): drawn like a templateless line; the commit turns it
// into a templateless line, or a templateless surface when closed. On a
// surface: inner lines of that surface in 2D (Features/pencil), an edge of
// that annotation's mesh in 3D (useDrawingPointerHandlers.commitPencil).
export default {
  key: "DRAW_PENCIL",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: PENCIL_LABEL,
  Icon: Create,
  editors: ALL_EDITORS,
  hotkey: {
    key: "d",
    // The 3D « Tourner » owns "d" (« Direction de l'axe »).
    yieldWhen: (state, ctx) =>
      ctx.isThreedEditor &&
      Boolean(state.threedEditor?.rotateAnnotationMode?.active),
  },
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
    startPencilDraw(dispatch, store.getState(), {
      threed: ctx.isThreedEditor,
    });
  },
};
