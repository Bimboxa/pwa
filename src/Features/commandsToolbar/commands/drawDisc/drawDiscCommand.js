import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// « Dessiner — DISC » (templateless draft, hotkey D when last used).
export default createTemplatelessDrawCommand("DISC", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
});
