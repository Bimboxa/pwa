import IconBaseMapPointHeight from "Features/icons/IconBaseMapPointHeight";

import {
  startBaseMapPointHeightPicking,
  stopBaseMapPointHeightPicking,
} from "Features/baseMapPointHeight/utils/baseMapPointHeightPicking";

import { ALL_EDITORS, EDITOR_2D } from "../../constants/commandEditors";
import { DRAW_IN_PROGRESS_REASON } from "../../utils/drawToolCommandState";

// « Altitude d'un point du fond de plan » (2D + 3D,
// Features/baseMapPointHeight): picks a point of a base map — same cursor and
// snaps as the first point of a drawing, constrained to the base map under
// the mouse — then a dialog asks for its absolute altitude; saving translates
// the base map vertically to bring the point there. Escape or a second click
// on the button exits.
export default {
  key: "SET_BASE_MAP_POINT_HEIGHT",
  usesSelection: false,
  label: "Altitude d'un point du fond de plan",
  Icon: IconBaseMapPointHeight,
  editors: ALL_EDITORS,
  getState(ctx) {
    if (ctx.viewerKey === "THREED" || ctx.viewerKey === "SCOPE") {
      return { enabled: false, reason: "Module en lecture seule" };
    }
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    if (ctx.baseMapPointHeightPickingActive) {
      return { enabled: true, active: true };
    }
    if (ctx.enabledDrawingMode) {
      return { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    if (ctx.editor === EDITOR_2D && !ctx.baseMap) {
      return { enabled: false, reason: "Aucun fond de plan affiché" };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch, store }) {
    if (ctx.baseMapPointHeightPickingActive) {
      stopBaseMapPointHeightPicking(dispatch, store.getState());
    } else {
      startBaseMapPointHeightPicking(dispatch, {
        threed: Boolean(ctx.isThreedEditor),
      });
    }
  },
};
