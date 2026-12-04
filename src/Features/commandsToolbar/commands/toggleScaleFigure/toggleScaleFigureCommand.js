import AccessibilityNewIcon from "@mui/icons-material/AccessibilityNew";

import { ALL_EDITORS } from "../../constants/commandEditors";
import ButtonToggleScaleFigure from "./ButtonToggleScaleFigure";

// « Personnage »: shows / hides the scale figure (Features/scaleFigure), to
// read the human scale. A view helper of the device, not an annotation.
// - 3D editor: a flat cut-out character standing in the scene and always
//   facing the camera; moved with the 3D « Déplacer » tool (grab it anywhere
//   on its card).
// - 2D editor: a round avatar of its head where it stands, on horizontal
//   base maps only (LayerScaleFigure2d). Display only.
// The character (one name, several outfits) comes from the organisation's
// configuration (appConfig.features.scaleFigures, images resolved by
// resolveAppConfig): without any outfit, the command is not offered at all.
// Its button carries a small drop-down to pick the outfit. `active` is
// resolved by the button (scaleFigure slice).
export default {
  key: "TOGGLE_SCALE_FIGURE",
  usesSelection: false,
  label: "Personnage",
  Icon: AccessibilityNewIcon,
  editors: ALL_EDITORS,
  isOffered(appConfig) {
    return (appConfig?.features?.scaleFigures?.items?.length ?? 0) > 0;
  },
  getState() {
    return { enabled: true };
  },
  Button: ButtonToggleScaleFigure,
};
