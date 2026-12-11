import IconRevolve from "Features/icons/IconRevolve";
import { startRevolve, stopRevolve } from "Features/threedRevolve/revolveSlice";

import { EDITOR_3D } from "../../constants/commandEditors";
import {
  DRAW_IN_PROGRESS_REASON,
  TOOL_IN_PROGRESS_REASON,
} from "../../utils/drawToolCommandState";
import { getSingleAnnotationState } from "../../utils/selectionCommandState";

const TYPES_REASON = "Réservé aux lignes";
const PICK_IN_PROGRESS_REASON = "Un mode de sélection est déjà actif";

// « Révolution » (3D editor — Features/threedRevolve): the selected POLYLINE
// is the PROFILE, revolved around an axis into a surface. Arms the mode
// (revolveSlice): a click gives a point of the axis, X / Y / Z its direction
// (A = « Autre »: a second click), R the angle (90 / 180 / 360 / typed); the
// candidate blinks in fluo green and a click, Space or Enter turns the
// polyline into the baked mesh (commitRevolveService) — unlike the
// REVOLUTION shape3D, nothing stays parametric. Active while armed; clicking
// again cancels. Once armed, the mode owns its letters
// (canFireCommandHotkey).
export default {
  key: "REVOLVE",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Révolution",
  Icon: IconRevolve,
  editors: [EDITOR_3D],
  getState(ctx) {
    if (ctx.revolveActive) return { enabled: true, active: true };
    const state = getSingleAnnotationState(ctx, ["POLYLINE"], TYPES_REASON);
    if (!state.enabled) return state;
    if (ctx.enabledDrawingMode) {
      return { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    if (ctx.activeThreedTool) {
      return { enabled: false, reason: TOOL_IN_PROGRESS_REASON };
    }
    if (ctx.subtractPickAnnotationId || ctx.sweepProfileAnnotationId) {
      return { enabled: false, reason: PICK_IN_PROGRESS_REASON };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    if (ctx.revolveActive) {
      dispatch(stopRevolve());
      return;
    }
    dispatch(startRevolve(ctx.selectedAnnotation.id));
  },
};
