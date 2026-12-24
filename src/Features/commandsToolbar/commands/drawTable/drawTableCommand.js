import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// « Dessiner — TABLE » (templateless draft): one click places the default
// table (Features/tableAnnotations), then edited in the table editor.
export default createTemplatelessDrawCommand("TABLE", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
});
