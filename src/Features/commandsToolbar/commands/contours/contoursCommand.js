import IconContours from "Features/icons/IconContours";

import ButtonContours from "./ButtonContours";
import { getTargetsState } from "../../utils/selectionCommandState";

export const CONTOURS_TYPES = ["POLYLINE", "STRIP", "POLYGON"];

// « Contours »: creates the boundary lines / bands of the selected walls
// (POLYLINE / STRIP — useWallBoundaries) and surfaces (POLYGON —
// usePolygonContours, exterior ring + one contour per cut) with a chosen
// polyline template. A 3D mesh counts as a surface: its plan projection
// (`mesh3dPlan`).
export default {
  key: "CONTOURS",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Contours",
  Icon: IconContours,
  Button: ButtonContours,
  getState: (ctx) =>
    getTargetsState(
      ctx,
      CONTOURS_TYPES,
      "Sélectionnez au moins une ligne, bande ou surface",
      { mesh3dPlan: true }
    ),
};
