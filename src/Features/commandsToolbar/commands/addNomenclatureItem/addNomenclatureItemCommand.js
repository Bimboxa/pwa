import LooksOneOutlined from "@mui/icons-material/LooksOneOutlined";

import {
  setActiveNomenclatureId,
  setShowNomenclatures,
} from "Features/annotationNomenclatures/annotationNomenclaturesSlice";
import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";

import { NOMENCLATURE_ITEM_MODE } from "Features/annotationNomenclatures/constants/nomenclatureConstants";
import resolveActiveNomenclature from "Features/annotationNomenclatures/utils/resolveActiveNomenclature";

import { EDITOR_2D } from "../../constants/commandEditors";
import {
  DRAW_IN_PROGRESS_REASON,
  TOOL_IN_PROGRESS_REASON,
} from "../../utils/drawToolCommandState";

const getNomenclature = (ctx) =>
  resolveActiveNomenclature({
    annotations: ctx.annotations,
    selectedAnnotation: ctx.selectedAnnotation,
    activeNomenclatureId: ctx.activeNomenclatureId,
    baseMapId: ctx.baseMap?.id,
  });

// « Ajouter un item » (Features/annotationNomenclatures): arms the
// NOMENCLATURE_ITEM mode (toggle) of the 2D editor. Two clicks per item: the
// annotation to point at (it glows under the cursor), then the place of the
// numbered disc, its axes snapping on the discs already placed. The item
// joins the selected nomenclature (or the one of the selected item), else
// the last used one, else the last drawn one of the base map; its row —
// number + name of the annotation template — is created when missing.
// The mode stays armed; Escape cancels the pending click, then leaves.
export default {
  key: "ADD_NOMENCLATURE_ITEM",
  // reads the selected nomenclature: kept while one is selected
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Ajouter un item de nomenclature",
  Icon: LooksOneOutlined,
  editors: [EDITOR_2D],
  getState(ctx) {
    if (ctx.enabledDrawingMode === NOMENCLATURE_ITEM_MODE) {
      return { enabled: true, active: true };
    }
    if (ctx.viewerMode) return { enabled: false, reason: ctx.readOnlyReason };
    if (ctx.enabledDrawingMode) {
      return { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
    }
    if (ctx.activeThreedTool) {
      return { enabled: false, reason: TOOL_IN_PROGRESS_REASON };
    }
    if (!getNomenclature(ctx)) {
      return {
        enabled: false,
        reason: "Créez d'abord une nomenclature sur ce fond de plan",
      };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch }) {
    if (ctx.enabledDrawingMode === NOMENCLATURE_ITEM_MODE) {
      dispatch(setEnabledDrawingMode(null));
      return;
    }
    const nomenclature = getNomenclature(ctx);
    if (!nomenclature) return;
    dispatch(setActiveNomenclatureId(nomenclature.id));
    dispatch(setShowNomenclatures(true));
    dispatch(setEnabledDrawingMode(NOMENCLATURE_ITEM_MODE));
  },
};
