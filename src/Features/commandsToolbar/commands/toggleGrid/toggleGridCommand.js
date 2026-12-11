import Grid4x4Icon from "@mui/icons-material/Grid4x4";

import { ALL_EDITORS, EDITOR_2D } from "../../constants/commandEditors";
import ButtonToggleGrid from "./ButtonToggleGrid";

// « Grille »: toggles the editor grid (Features/editorGrid, a device
// preference shared by both editors, not a base map property) whose nodes
// are snap targets while drawing / moving.
// - 2D editor: a metric grid over the current base map. Needs its scale.
// - 3D editor: an endless ground grid on the horizontal plane of the user
//   frame (origin + yaw of threedEditor.axesSettings), fading with the
//   distance (threedEditor/js/GroundGridManager). Metric in world space: no
//   base map scale needed.
// Its button carries a small drop-down: cell size, « Grille dynamique » (the
// cell size follows the zoom). `active` is resolved by the button
// (editorGrid slice).
export default {
  key: "TOGGLE_GRID",
  usesSelection: false,
  // the grid is a snap target of the vertex / move edits of a selected
  // annotation: its toggle stays in the toolbar on a selection
  keepOnSelection: true,
  label: "Grille",
  Icon: Grid4x4Icon,
  editors: ALL_EDITORS,
  getState(ctx) {
    if (ctx.editor === EDITOR_2D && !ctx.hasScale) {
      return { enabled: false, reason: "Échelle du fond de plan requise" };
    }
    return { enabled: true };
  },
  Button: ButtonToggleGrid,
};
