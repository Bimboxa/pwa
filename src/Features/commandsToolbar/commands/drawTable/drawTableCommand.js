import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";
import { DRAW_IN_PROGRESS_REASON } from "../../utils/drawToolCommandState";

// « Dessiner — TABLE » (templateless draft): one click places the default
// table (Features/tableAnnotations), then edited in the table editor.
const drawTable = createTemplatelessDrawCommand("TABLE", {
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
});

export default {
  ...drawTable,
  getState(ctx) {
    const state = drawTable.getState(ctx);
    // the table draft armed by « Créer une nomenclature » is that command's
    if (state.active && ctx.isNomenclatureDraft) {
      return { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    return state;
  },
};
