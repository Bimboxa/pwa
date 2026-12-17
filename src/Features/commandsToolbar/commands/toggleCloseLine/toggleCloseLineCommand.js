import { CloseFullscreen } from "@mui/icons-material";

import db from "App/db/db";

import resolveClosedStripOrientation from "Features/annotations/utils/resolveClosedStripOrientation";

import { getSingleAnnotationState } from "../../utils/selectionCommandState";

// « Fermer / Ouvrir la ligne »: toggles `closeLine` of the selected POLYLINE /
// STRIP (the band / stroke closes on its first point). A STRIP band keeps its
// side across the toggle.
export default {
  key: "TOGGLE_CLOSE_LINE",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Fermer / Ouvrir la ligne",
  Icon: CloseFullscreen,
  getState(ctx) {
    const state = getSingleAnnotationState(
      ctx,
      ["POLYLINE", "STRIP"],
      "Réservé aux lignes et aux bandes"
    );
    if (!state.enabled) return state;
    return { enabled: true, active: Boolean(ctx.selectedAnnotation.closeLine) };
  },
  async run(ctx) {
    const a = ctx.selectedAnnotation;
    const updates = { closeLine: !a.closeLine };
    // STRIP: the orientation sign reads differently on an open and on a closed
    // line — remap it so the band stays on the same side.
    if (a.type === "STRIP") {
      const orientation = a.stripOrientation ?? 1;
      const next = resolveClosedStripOrientation(a.points, orientation);
      if (next !== orientation) updates.stripOrientation = next;
    }
    await db.annotations.update(a.id, updates);
  },
};
