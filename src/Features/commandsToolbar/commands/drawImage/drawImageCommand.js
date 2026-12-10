import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// « Dessiner — IMAGE » (templateless draft, hotkey D when last used).
export default createTemplatelessDrawCommand("IMAGE", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
});
