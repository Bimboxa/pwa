import LayersOutlined from "@mui/icons-material/LayersOutlined";

import { setLevelPlanesMenuOpen } from "../../commandsToolbarSlice";

import ButtonManageLevelPlanes from "./ButtonManageLevelPlanes";

// « Gestionnaire des plans de niveau »: opens, under its button
// (ButtonManageLevelPlanes), the menu of the level planes
// of the displayed base map (Features/levelPlanes) — name, surface /
// sous-face, height, slope, delete — and « Caler tous les murs ». Read only
// in a read-only scope.
export default {
  key: "MANAGE_LEVEL_PLANES",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Gestionnaire des plans de niveau",
  Icon: LayersOutlined,
  Button: ButtonManageLevelPlanes,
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
    dispatch(setLevelPlanesMenuOpen(true));
  },
};
