import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// « Dessiner — DETAIL » (templateless draft, hotkey D when last used).
export default createTemplatelessDrawCommand("DETAIL", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
});
