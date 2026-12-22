import { toggleAnnotationTemplateHidden } from "Features/scopeVisibility/scopeVisibilitySlice";

import IconLevelPlanesVisibility from "Features/levelPlanes/components/IconLevelPlanesVisibility";
import { LEVEL_PLANES_TEMPLATE_ID } from "Features/annotations/utils/templatelessAnnotations";

import { ALL_EDITORS } from "../../constants/commandEditors";

// « Afficher les plans de niveau » (Dessin module, 2D and 3D —
// Features/levelPlanes): shows / hides every level plane at once, through
// their eye sentinel (`scopeVisibility`, LEVEL_PLANES_TEMPLATE_ID) — the
// same switch as the eye of the manager's title. Global: while off, no plane
// is drawn, whatever the eye of each plane (session hide, manager rows);
// back on, each plane follows its own eye again.
export default {
  key: "TOGGLE_LEVEL_PLANES",
  usesSelection: false,
  // a display toggle: kept on a selection
  keepOnSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Afficher les plans de niveau",
  getLabel: (ctx) =>
    ctx?.showLevelPlanes
      ? "Masquer les plans de niveau"
      : "Afficher les plans de niveau",
  Icon: IconLevelPlanesVisibility,
  editors: ALL_EDITORS,
  getState(ctx) {
    if (ctx.viewerKey !== "MAP") {
      return { enabled: false, reason: "Réservé au module Dessin" };
    }
    return { enabled: true, active: Boolean(ctx.showLevelPlanes) };
  },
  run(ctx, { dispatch }) {
    dispatch(toggleAnnotationTemplateHidden(LEVEL_PLANES_TEMPLATE_ID));
  },
};
