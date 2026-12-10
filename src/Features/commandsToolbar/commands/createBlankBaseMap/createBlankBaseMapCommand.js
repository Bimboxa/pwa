import IconCreateBaseMap from "Features/icons/IconCreateBaseMap";
import {
  startBlankBaseMapPlacement,
  stopBlankBaseMapPlacement,
} from "Features/threedBaseMapCreate/blankBaseMapPlacementSlice";

import { EDITOR_3D } from "../../constants/commandEditors";
import { DRAW_IN_PROGRESS_REASON } from "../../utils/drawToolCommandState";

// « Ajouter un fond de plan (page blanche) » (3D editor —
// Features/threedBaseMapCreate): a blank page follows the cursor, centred on
// the point snapped like the first point of a 3D drawing and glued on the
// plane detected under it, inside a blinking fluo green frame. T / F / E / N
// cycle its size, format, scale and normal axis; a click or Space creates the
// base map, which becomes the main one. A second click on the armed button
// cancels. Offered next to « Déplacer » / « Tourner le fond de plan », with
// the same availability.
// Hotkey « F » (3D editor) arms the placement; once armed, the placement owns
// its letters (canFireCommandHotkey), so « F » then cycles the page format.
// The meshing mode keeps its own « F » (merge adjacent faces).
export default {
  key: "CREATE_BLANK_BASE_MAP",
  usesSelection: false,
  label: "Ajouter un fond de plan (page blanche)",
  Icon: IconCreateBaseMap,
  editors: [EDITOR_3D],
  hotkey: {
    key: "f",
    plainOnly: true,
    editors: [EDITOR_3D],
    yieldWhen: (state) => Boolean(state.threedEditor?.meshingMode?.active),
  },
  getState(ctx) {
    if (ctx.viewerKey === "THREED" || ctx.viewerKey === "SCOPE") {
      return { enabled: false, reason: "Module en lecture seule" };
    }
    if (ctx.blankBaseMapPlacementActive) return { enabled: true, active: true };
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    if (!ctx.selectedScopeId) {
      return { enabled: false, reason: "Sélectionnez un plan de repérage" };
    }
    if (ctx.enabledDrawingMode) {
      return { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    dispatch(
      ctx.blankBaseMapPlacementActive
        ? stopBlankBaseMapPlacement()
        : startBlankBaseMapPlacement()
    );
  },
};
