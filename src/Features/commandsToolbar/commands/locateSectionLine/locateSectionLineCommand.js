import IconLocateSectionLine from "Features/icons/IconLocateSectionLine";
import {
  isBaseMapLinkDraft,
  stopBaseMapLinkTools,
} from "Features/baseMapLinks/utils/startBaseMapLinkTools";
import { SECTION_BASE_MAP_MODULE_KEYS } from "Features/baseMapLinks/utils/startSectionBaseMapPlacementTool";

import { EDITOR_2D } from "../../constants/commandEditors";
import {
  DRAW_IN_PROGRESS_REASON,
  TOOL_IN_PROGRESS_REASON,
} from "../../utils/drawToolCommandState";
import ButtonLocateSectionLine from "./ButtonLocateSectionLine";

// « Localiser un trait de coupe » (Fonds de plan and Dessin modules, 2D
// editor — Features/baseMapLinks): on a VERTICAL base map (coupe /
// élévation), arms the two-click locating of a section mark (BASE_MAP_LINK)
// drawn on a plan of the scope. 1st click = anchor of the mark, 2nd click =
// its direction: the base map keeps its scale (« Adapter l'échelle » of the
// drawing helper is off by default) and is posed in 3D from the mark
// (resyncBaseMapLinkPlacementsService). Same tool as the rows of the « Traits
// de coupe » section of the Fonds de plan listings popper.
//
// The mark is picked by the button (ButtonLocateSectionLine): armed at once
// when the scope has a single one, through a menu otherwise. A second click
// on the armed button disarms it.
export default {
  key: "LOCATE_SECTION_LINE",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Localiser un trait de coupe",
  Icon: IconLocateSectionLine,
  editors: [EDITOR_2D],
  Button: ButtonLocateSectionLine,
  getState(ctx) {
    if (!SECTION_BASE_MAP_MODULE_KEYS.includes(ctx.viewerKey)) {
      return {
        enabled: false,
        reason: "Réservé aux modules Fonds de plan et Dessin",
      };
    }
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    if (!ctx.selectedScopeId) {
      return { enabled: false, reason: "Sélectionnez un plan de repérage" };
    }
    if (!ctx.baseMap) {
      return { enabled: false, reason: "Sélectionnez un fond de plan" };
    }
    if (ctx.enabledDrawingMode) {
      const active =
        isBaseMapLinkDraft({ type: ctx.newAnnotationType }) &&
        ctx.isVerticalBaseMap;
      return active
        ? { enabled: true, active: true }
        : { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    if (ctx.activeThreedTool) {
      return { enabled: false, reason: TOOL_IN_PROGRESS_REASON };
    }
    if (!ctx.isVerticalBaseMap) {
      return {
        enabled: false,
        reason:
          "Réservé aux coupes / élévations (fond de plan vertical) — sur un plan, dessinez le trait de coupe",
      };
    }
    return { enabled: true };
  },
  // Disarm only: arming needs the mark, picked by the button.
  run(ctx, { dispatch }) {
    if (ctx.enabledDrawingMode) stopBaseMapLinkTools(dispatch);
  },
};
