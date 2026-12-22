import { Cached } from "@mui/icons-material";

import { getMeshingToolCommandState } from "../../utils/meshingCommandState";
import { getSingleAnnotationState } from "../../utils/selectionCommandState";

// « Basculer ligne ↔ bande (mur) »: cycles the selected POLYLINE / STRIP (open
// or closed) through POLYLINE → STRIP (side A) → STRIP (side B) → POLYLINE
// while keeping the thick band visually fixed (useToggleAnnotationStripType,
// `deps.toggleStripType`).
// Hotkey A: while the command is enabled, the letter is taken from « Axe de
// révolution » (REVOLUTION_AXIS yields on it) — on a selected line as well as
// on a band, so repeated presses walk the whole cycle. Smart detect keeps A
// (pattern detection), and so does « Ajouter une maille » in the Maillage
// module.
export default {
  key: "TOGGLE_STRIP_TYPE",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Basculer ligne ↔ bande (mur)",
  Icon: Cached,
  hotkey: {
    key: "a",
    plainOnly: true,
    yieldWhen: (state, ctx) =>
      ctx.smartDetectEnabled ||
      getMeshingToolCommandState(ctx, "CREATE").enabled,
  },
  getState: (ctx) =>
    getSingleAnnotationState(
      ctx,
      ["POLYLINE", "STRIP"],
      "Réservé aux lignes et aux bandes"
    ),
  run(ctx, { toggleStripType }) {
    return toggleStripType(ctx.selectedAnnotation);
  },
};
