import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// « Dessiner — POLYLINE » (templateless draft), hotkey L in both editors.
export default createTemplatelessDrawCommand("POLYLINE", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  hotkey: { key: "l", plainOnly: true },
});
