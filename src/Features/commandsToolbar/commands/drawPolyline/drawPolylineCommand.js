import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// « Dessiner — POLYLINE » (templateless draft, hotkey D when last used).
export default createTemplatelessDrawCommand("POLYLINE", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
});
