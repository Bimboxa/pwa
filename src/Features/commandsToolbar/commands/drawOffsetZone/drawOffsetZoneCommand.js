import IconDrawOffsetZone from "Features/icons/IconDrawOffsetZone";
import { OFFSET_ZONE_MODULE_KEYS } from "Features/offsetZones/utils/offsetZonePredicates";
import {
  startDrawOffsetZone,
  stopOffsetZoneTools,
} from "Features/offsetZones/utils/startOffsetZoneTools";

import { EDITOR_2D } from "../../constants/commandEditors";
import { DRAW_IN_PROGRESS_REASON } from "../../utils/drawToolCommandState";

// « Dessiner une zone décalée » (Fonds de plan and Dessin modules, 2D —
// Features/offsetZones): arms the click-by-click draw of an offset zone, a
// polygon masking a part of the base map image. In 3D that part of the image
// and the annotations of the zone are shifted along the normal of the base
// map (« Déplacer », M). Holes are cut with « Ouverture » (O) on the selected
// zone. A second click on the armed button disarms it.
//
// Not gated by getDrawToolsGate: the Fonds de plan module forces the SELECT
// interaction mode for its listings popper (legend), which that gate reads.
// No scope needed: a zone belongs to its base map.
export default {
  key: "DRAW_OFFSET_ZONE",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Dessiner une zone décalée",
  Icon: IconDrawOffsetZone,
  editors: [EDITOR_2D],
  getState(ctx) {
    if (!OFFSET_ZONE_MODULE_KEYS.includes(ctx.viewerKey)) {
      return {
        enabled: false,
        reason: "Réservé aux modules Fonds de plan et Dessin",
      };
    }
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    if (!ctx.baseMap) {
      return { enabled: false, reason: "Sélectionnez un fond de plan" };
    }
    if (ctx.enabledDrawingMode) {
      return ctx.isOffsetZoneDraft
        ? { enabled: true, active: true }
        : { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    if (ctx.enabledDrawingMode) {
      stopOffsetZoneTools(dispatch);
      return;
    }
    startDrawOffsetZone(dispatch);
  },
};
