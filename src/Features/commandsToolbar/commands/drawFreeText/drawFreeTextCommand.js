import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// « Dessiner — FREE_TEXT » (templateless draft, hotkey D when last used).
export default createTemplatelessDrawCommand("FREE_TEXT", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
});
