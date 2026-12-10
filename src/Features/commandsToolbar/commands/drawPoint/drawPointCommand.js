import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// « Dessiner — POINT » (templateless draft, hotkey D when last used).
export default createTemplatelessDrawCommand("POINT", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
});
