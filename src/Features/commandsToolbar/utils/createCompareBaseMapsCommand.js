import { setBaseMapsCompareAxis } from "Features/viewers/viewersSlice";

import { EDITOR_2D } from "../constants/commandEditors";

// « Comparer les fonds de plan » (2D editor of the Dessin module —
// Features/baseMapsCompare): toggles a slider line across the editor, the
// main base map on one side, the base maps overlaid on it (eye / badge of
// the base maps list, Features/baseMapOverlays) on the other side. One
// command per direction of the line (`axis`): the two exclude each other
// (`viewers.baseMapsCompareAxis`). Enabled only while at least one other
// base map is displayed over the main one. A display toggle on base maps:
// not a DRAWING_COMMAND.
export default function createCompareBaseMapsCommand({
  key,
  label,
  Icon,
  axis,
}) {
  return {
    key,
    usesSelection: false,
    // a display toggle: kept on a selection
    keepOnSelection: true,
    label,
    Icon,
    editors: [EDITOR_2D],
    getState(ctx) {
      if (ctx.viewerKey !== "MAP") {
        return { enabled: false, reason: "Réservé au module Dessin" };
      }
      if (!(ctx.displayedBaseMapOverlaysCount > 0)) {
        return {
          enabled: false,
          reason: "Affichez au moins un autre fond de plan sur le plan actif",
        };
      }
      return { enabled: true, active: ctx.baseMapsCompareAxis === axis };
    },
    run(ctx, { dispatch }) {
      dispatch(
        setBaseMapsCompareAxis(ctx.baseMapsCompareAxis === axis ? null : axis)
      );
    },
  };
}
