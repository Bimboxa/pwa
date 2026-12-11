import { EDITOR_3D } from "../../constants/commandEditors";
import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// Also offered in the Maillage module's 3D editor (`meshes`).
// « Dessiner — COTE » (templateless draft, hotkey D when last used).
// Hotkey « Q » (3D editor) is the bottom-left « Cote » button's
// (ButtonQuickCoteThreed, which shows the letter): declared here to ride the
// shared hotkey guards, never badged on the toolbar button.
export default createTemplatelessDrawCommand("COTE", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  hotkey: {
    key: "q",
    plainOnly: true,
    editors: [EDITOR_3D],
    showBadgeWhen: () => false,
  },
  meshes: true,
});
