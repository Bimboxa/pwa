import IconDrawAnchorNetwork from "Features/icons/IconDrawAnchorNetwork";
import {
  startDrawAnchorNetwork,
  stopDrawAnchorNetwork,
} from "Features/anchorNetworks/utils/anchorNetworkDraw";

import { EDITOR_2D } from "../../constants/commandEditors";
import { DRAW_IN_PROGRESS_REASON } from "../../utils/drawToolCommandState";

// « Dessiner un réseau de points d'ancrage » (2D — Features/anchorNetworks):
// arms the click-by-click draw of an anchor network, exactly like a polyline
// (same snaps and axis locks; double click / Enter ends it) — the draft
// toolbar then offers the other tools (rectangle, segment, circles). The
// network belongs to the scope and to the displayed base map; a line drawn
// onto an existing network joins it. Moving one of its points later carries
// the branches without locked point (translation + rotation) and the
// vertices of the displayed annotations lying on the points that move; the
// branches holding a locked point stay.
// A second click on the armed button disarms it.
//
// Not gated by getDrawToolsGate: no template, no listing needed.
export default {
  key: "DRAW_ANCHOR_NETWORK",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Dessiner un réseau de points d'ancrage",
  Icon: IconDrawAnchorNetwork,
  editors: [EDITOR_2D],
  getState(ctx) {
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    if (!ctx.selectedScopeId) {
      return { enabled: false, reason: "Sélectionnez un plan de repérage" };
    }
    if (!ctx.baseMap) {
      return { enabled: false, reason: "Sélectionnez un fond de plan" };
    }
    if (ctx.enabledDrawingMode) {
      return ctx.isAnchorNetworkDraft
        ? { enabled: true, active: true }
        : { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    if (ctx.enabledDrawingMode) {
      stopDrawAnchorNetwork(dispatch);
      return;
    }
    startDrawAnchorNetwork(dispatch);
  },
};
