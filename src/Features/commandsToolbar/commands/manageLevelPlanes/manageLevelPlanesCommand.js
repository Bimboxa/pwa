import LayersOutlined from "@mui/icons-material/LayersOutlined";

import { setLevelPlanesDialogOpen } from "../../commandsToolbarSlice";

// « Gestionnaire des plans de niveau »: opens the list of the level planes
// of the displayed base map (Features/levelPlanes) — name, surface /
// sous-face, height, slope, delete — and « Caler tous les murs ». Read only
// in a read-only scope.
export default {
  key: "MANAGE_LEVEL_PLANES",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Gestionnaire des plans de niveau",
  Icon: LayersOutlined,
  getState(ctx) {
    if (ctx.viewerKey !== "MAP") {
      return { enabled: false, reason: "Réservé au module Dessin" };
    }
    if (!ctx.selectedScopeId) {
      return { enabled: false, reason: "Sélectionnez un plan de repérage" };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    dispatch(setLevelPlanesDialogOpen(true));
  },
};
