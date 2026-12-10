import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// « Dessiner — LABEL » (templateless draft, hotkey D when last used).
export default createTemplatelessDrawCommand("LABEL", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
});
