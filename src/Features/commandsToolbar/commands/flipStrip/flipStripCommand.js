import { Flip } from "@mui/icons-material";

import isDoorOpeningSelected from "../../utils/isDoorOpeningSelected";
import { getSingleAnnotationState } from "../../utils/selectionCommandState";

// « Inverser le sens » of the selected STRIP / LINEAR_LAYOUT
// (stripOrientation ±1). Goes through useUpdateAnnotation
// (`deps.updateAnnotation`) so the openings glued on the band's median line
// follow the side flip.
// Hotkey S: while the command is enabled, the letter is taken from
// « Dessiner — Surface » (DRAW_POLYGON yields on it). A selected DOOR opening
// keeps S for its own side flip (InteractionLayer).
export default {
  key: "FLIP_STRIP",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Inverser le sens",
  Icon: Flip,
  hotkey: {
    key: "s",
    plainOnly: true,
    yieldWhen: (state, ctx) => isDoorOpeningSelected(ctx),
  },
  getState: (ctx) =>
    getSingleAnnotationState(
      ctx,
      ["STRIP", "LINEAR_LAYOUT"],
      "Réservé aux bandes et aux calepinages"
    ),
  async run(ctx, { updateAnnotation }) {
    const a = ctx.selectedAnnotation;
    if (!a?.id) return;
    await updateAnnotation({
      id: a.id,
      stripOrientation: (a.stripOrientation ?? 1) * -1,
    });
  },
};
