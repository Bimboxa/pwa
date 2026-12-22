import IconLevelPlane from "Features/levelPlanes/components/IconLevelPlane";
import startLevelPlaneDraw from "Features/levelPlanes/utils/startLevelPlaneDraw";

import { EDITOR_2D } from "../../constants/commandEditors";
import {
  DRAW_IN_PROGRESS_REASON,
  getDrawToolsGate,
} from "../../utils/drawToolCommandState";

// « Dessiner un plan de niveau » (Dessin module, 2D — Features/levelPlanes):
// arms the regular surface tools, exactly as « Dessiner — Surface »; the
// committed POLYGON is a level plane (`isLevelPlane`): a height reference,
// surface or sous-face, possibly sloped (« Ajouter une pente »), the walls
// are fitted to (« Caler les murs » — edit toolbar, properties, manager).
// Its height is the offset typed in the drawing toolbar.
export default {
  key: "DRAW_LEVEL_PLANE",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Dessiner un plan de niveau",
  Icon: IconLevelPlane,
  editors: [EDITOR_2D],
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
      return ctx.isLevelPlaneDraft
        ? { enabled: true, active: true }
        : { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch, store }) {
    startLevelPlaneDraw(dispatch, store.getState());
  },
};
