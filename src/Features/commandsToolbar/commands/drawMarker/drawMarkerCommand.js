import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// « Dessiner — MARKER » (templateless draft, hotkey D when last used).
export default createTemplatelessDrawCommand("MARKER", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
});
