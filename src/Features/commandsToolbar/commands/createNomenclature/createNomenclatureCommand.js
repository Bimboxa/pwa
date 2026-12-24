import FormatListNumbered from "@mui/icons-material/FormatListNumbered";

import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setShowNomenclatures } from "Features/annotationNomenclatures/annotationNomenclaturesSlice";

import { createNomenclatureTable } from "Features/annotationNomenclatures/utils/nomenclatureTable";

import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";
import { DRAW_IN_PROGRESS_REASON } from "../../utils/drawToolCommandState";

// The templateless « Tableau » draw carries the placement (one click = the
// top-left corner of the table), its gates and its commit.
const drawTable = createTemplatelessDrawCommand("TABLE");

// « Créer une nomenclature » (Features/annotationNomenclatures): one click
// places a table with the two columns of a nomenclature (item number,
// designation) and flags it `nomenclature` — the rows are then filled by
// « Ajouter un item ». The other columns are added in the table editor.
export default {
  ...drawTable,
  key: "CREATE_NOMENCLATURE",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Créer une nomenclature",
  Icon: FormatListNumbered,
  icon: undefined,
  getState(ctx) {
    const state = drawTable.getState(ctx);
    // a table draft is armed: this command's only when it is a nomenclature
    if (state.active && !ctx.isNomenclatureDraft) {
      return { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    return state;
  },
  run(ctx, deps) {
    drawTable.run(ctx, deps);
    const { dispatch, store } = deps;
    const draft = store.getState().annotations.newAnnotation;
    if (draft?.type !== "TABLE" && draft?.drawingShape !== "TABLE") return;
    dispatch(
      setNewAnnotation({
        ...draft,
        table: createNomenclatureTable(),
        nomenclature: { items: [] },
      })
    );
    // a nomenclature drawn while they are hidden would vanish at once
    dispatch(setShowNomenclatures(true));
  },
};
