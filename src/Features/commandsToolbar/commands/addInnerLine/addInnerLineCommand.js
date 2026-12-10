import Polyline from "@mui/icons-material/Polyline";

import createPolygonLineCommand from "../../utils/createPolygonLineCommand";

const hasLines = (lines) => (lines || []).some((l) => l?.points?.length >= 2);

// « Ajouter une ligne intérieure » (ADD_INNER_LINE drawing mode) on the
// selected POLYGON: lines joining its vertices and new interior vertices,
// splitting the surface into faces (roof ridges and hips, floor slopes). The
// heights are then set per vertex (2D panel, 3D drag). Iso lines / profiles
// own the 3D partition of the surface: not combined with them.
export default createPolygonLineCommand({
  key: "ADD_INNER_LINE",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Ajouter une ligne intérieure",
  Icon: Polyline,
  drawingMode: "ADD_INNER_LINE",
  types: ["POLYGON"],
  typesReason: "Réservé aux surfaces",
  extraCheck: (ctx) =>
    hasLines(ctx.selectedAnnotation?.isoHeightLines) ||
    hasLines(ctx.selectedAnnotation?.profileLines)
      ? {
          enabled: false,
          reason: "Indisponible avec des courbes de niveau ou des profils",
        }
      : null,
});
