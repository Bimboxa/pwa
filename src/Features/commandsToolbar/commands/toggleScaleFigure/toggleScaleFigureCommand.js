import AccessibilityNewIcon from "@mui/icons-material/AccessibilityNew";

import { setScaleFigureEnabled } from "Features/scaleFigure/scaleFigureSlice";

import { ALL_EDITORS, EDITOR_2D } from "../../constants/commandEditors";
import ButtonToggleScaleFigure from "./ButtonToggleScaleFigure";

// « Personnage »: shows / hides the scale figure (Features/scaleFigure), to
// read the human scale. A view helper of the device, not an annotation.
// - 3D editor: a flat cut-out character standing in the scene and always
//   facing the camera; moved with the 3D « Déplacer » tool (grab it anywhere
//   on its card).
// - 2D editor: a round avatar of its head where it stands, on horizontal
//   base maps only (LayerScaleFigure2d), selected then dragged from there;
//   PopperScaleFigureSectionView shows the nearest section as it sees it.
// Hotkey E in the 2D editor only: « Évider » (same letter, earlier in the
// registry) keeps it while a surface / line is selected, and the letter is
// « Extruder » in the 3D editor. The right panel « Élévation » tool thus
// loses the plain E in 2D (hotkey claims).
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
  hotkey: { key: "e", editors: [EDITOR_2D] },
  getState() {
    return { enabled: true };
  },
  run(ctx, { dispatch, store }) {
    dispatch(setScaleFigureEnabled(!store.getState().scaleFigure.enabled));
  },
  Button: ButtonToggleScaleFigure,
};
