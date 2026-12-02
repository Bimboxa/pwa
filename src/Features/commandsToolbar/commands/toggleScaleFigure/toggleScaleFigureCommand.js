import AccessibilityNewIcon from "@mui/icons-material/AccessibilityNew";

import { EDITOR_3D } from "../../constants/commandEditors";
import ButtonToggleScaleFigure from "./ButtonToggleScaleFigure";

// « Personnage »: shows / hides the scale figure of the 3D editor
// (Features/scaleFigure) — a flat cut-out character standing in the scene and
// always facing the camera, to read the human scale. A view helper of the
// device, not an annotation; moved with the 3D « Déplacer » tool (grab it
// anywhere on its card).
// The characters come from the organisation's configuration
// (appConfig.features.scaleFigures.items, images resolved by
// resolveAppConfig): without any, the command is not offered at all.
// Its button carries a small drop-down to pick the character. `active` is
// resolved by the button (scaleFigure slice).
export default {
  key: "TOGGLE_SCALE_FIGURE",
  usesSelection: false,
  label: "Personnage",
  Icon: AccessibilityNewIcon,
  editors: [EDITOR_3D],
  isOffered(appConfig) {
    return (appConfig?.features?.scaleFigures?.items?.length ?? 0) > 0;
  },
  getState() {
    return { enabled: true };
  },
  Button: ButtonToggleScaleFigure,
};
