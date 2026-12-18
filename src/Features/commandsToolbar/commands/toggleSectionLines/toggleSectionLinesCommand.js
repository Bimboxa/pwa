import IconSectionLine from "Features/icons/IconSectionLine";
import { setShowSectionMarks } from "Features/popperMapListings/popperMapListingsSlice";
import { SECTION_BASE_MAP_MODULE_KEYS } from "Features/baseMapLinks/utils/startSectionBaseMapPlacementTool";

import { ALL_EDITORS } from "../../constants/commandEditors";

// « Afficher les traits de coupe » (Fonds de plan and Dessin modules, 2D and
// 3D — Features/baseMapLinks): shows / hides the section marks
// (BASE_MAP_LINK) of the scope, `popperMapListings.showSectionMarks`. A view
// toggle of the session, on by default; arming « Dessiner » / « Localiser un
// trait de coupe » turns it back on. The traces of the vertical base maps
// (red lines) are a separate setting: the « Plans verticaux » eye at the
// bottom of the base maps list.
export default {
  key: "TOGGLE_SECTION_LINES",
  usesSelection: false,
  // a display toggle: kept on a selection
  keepOnSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Afficher les traits de coupe",
  getLabel: (ctx) =>
    ctx?.showSectionMarks
      ? "Masquer les traits de coupe"
      : "Afficher les traits de coupe",
  Icon: IconSectionLine,
  editors: ALL_EDITORS,
  getState(ctx) {
    if (!SECTION_BASE_MAP_MODULE_KEYS.includes(ctx.viewerKey)) {
      return {
        enabled: false,
        reason: "Réservé aux modules Fonds de plan et Dessin",
      };
    }
    return { enabled: true, active: Boolean(ctx.showSectionMarks) };
  },
  run(ctx, { dispatch }) {
    dispatch(setShowSectionMarks(!ctx.showSectionMarks));
  },
};
