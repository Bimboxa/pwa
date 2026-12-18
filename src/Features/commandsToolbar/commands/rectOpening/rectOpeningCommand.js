import IconRectOpening from "Features/icons/IconRectOpening";
import {
  startRectOpening,
  stopRectOpening,
} from "Features/threedRectOpening/rectOpeningSlice";

import { EDITOR_3D } from "../../constants/commandEditors";
import {
  DRAW_IN_PROGRESS_REASON,
  TOOL_IN_PROGRESS_REASON,
  getDrawToolsGate,
} from "../../utils/drawToolCommandState";

const PICK_IN_PROGRESS_REASON = "Un mode de sélection est déjà actif";

// « Ouverture rectangulaire » (3D editor — Features/threedRectOpening): arms
// the tool (rectOpeningSlice). A rectangular opening follows the cursor,
// glued on the face under it, its box pulsing in neon green; L / H / P then
// a value set its width, height and depth, R turns it by 90°, N picks its
// plane (Auto → Z → X → Y), A the point held by the cursor. A click, Space
// or Enter carves the box for good out of every annotation it goes through
// (carveRectOpeningService); the tool stays armed for the next opening.
// Active while armed; clicking again leaves. Once armed, the tool owns its
// letters (canFireCommandHotkey).
// Hotkey « O » (3D editor) arms the tool — the 3D twin of « Ouverture »
// (CUT), which owns « O » in the 2D editor.
export default {
  key: "RECT_OPENING",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Ouverture rectangulaire",
  Icon: IconRectOpening,
  editors: [EDITOR_3D],
  hotkey: { key: "o", plainOnly: true, editors: [EDITOR_3D] },
  getState(ctx) {
    if (ctx.rectOpeningActive) return { enabled: true, active: true };
    if (ctx.viewerKey === "MESHES") {
      return { enabled: false, reason: "Disponible dans le module Dessin" };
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
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    dispatch(ctx.rectOpeningActive ? stopRectOpening() : startRectOpening());
  },
};
