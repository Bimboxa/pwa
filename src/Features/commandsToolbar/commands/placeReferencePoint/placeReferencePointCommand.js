import IconAddReferencePoint from "Features/icons/IconAddReferencePoint";

import {
  startReferencePointPlacement,
  stopReferencePointPlacement,
} from "Features/referencePoints/utils/referencePointPlacement";

import { ALL_EDITORS, EDITOR_2D } from "../../constants/commandEditors";
import { DRAW_IN_PROGRESS_REASON } from "../../utils/drawToolCommandState";

// « Ajouter un point de repère » (2D + 3D, Features/referencePoints): arms
// the placement of reference points — named landmarks of the SCOPE ("R1",
// "R2"…), stored in absolute world coordinates, shown in the 3D scene and,
// in the 2D editor of ANY base map, at their projection on its plane; snap
// targets in both. Each click creates one point, the tool stays armed
// (Escape or a second click on the button exits). Arming turns their display
// on (« Points de repère » command, TOGGLE_REFERENCE_POINTS).
// - 2D editor: the point lies in the plane of the current base map (needs
//   its scale); the usual 2D snaps apply.
// - 3D editor: vertex → edge → base map plane → grid node → free point.
export default {
  key: "PLACE_REFERENCE_POINT",
  usesSelection: false,
  label: "Ajouter un point de repère",
  Icon: IconAddReferencePoint,
  editors: ALL_EDITORS,
  getState(ctx) {
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    if (!ctx.selectedScopeId) {
      return { enabled: false, reason: "Sélectionnez un plan de repérage" };
    }
    if (ctx.referencePointPlacementActive) {
      return { enabled: true, active: true };
    }
    if (ctx.enabledDrawingMode) {
      return { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    if (ctx.editor === EDITOR_2D && !ctx.hasScale) {
      return { enabled: false, reason: "Échelle du fond de plan requise" };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch, store }) {
    if (ctx.referencePointPlacementActive) {
      stopReferencePointPlacement(dispatch, store.getState());
    } else {
      startReferencePointPlacement(dispatch, {
        threed: Boolean(ctx.isThreedEditor),
      });
    }
  },
};
