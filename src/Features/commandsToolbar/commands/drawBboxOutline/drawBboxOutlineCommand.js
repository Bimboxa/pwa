import IconBboxOutline from "Features/icons/IconBboxOutline";

import drawBboxOutlineService, {
  BBOX_OUTLINE_DRAFT_KEY,
} from "./drawBboxOutlineService";
import { EDITOR_2D } from "../../constants/commandEditors";
import { getTargetsState, getTargets } from "../../utils/selectionCommandState";

const TYPES = ["OBJECT_3D"];
const TYPES_REASON = "Sélectionnez au moins un objet 3D";

// « Dessiner le contour de la bbox »: draws the footprint rectangle of the
// selected 3D objects as closed templateless lines (drawBboxOutlineService) —
// e.g. to snap on the centre of a circular object.
export default {
  key: "DRAW_BBOX_OUTLINE",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  editors: [EDITOR_2D],
  label: "Dessiner le contour de la bbox",
  Icon: IconBboxOutline,
  getState: (ctx) => getTargetsState(ctx, TYPES, TYPES_REASON),
  run(ctx, { dispatch, store }) {
    const state = store.getState();
    return drawBboxOutlineService({
      annotations: getTargets(ctx, TYPES),
      baseMap: ctx.baseMap,
      projectId: state.projects.selectedProjectId,
      scopeId: ctx.selectedScopeId,
      draftProps:
        state.mapEditor.draftPropsByTemplateId?.[BBOX_OUTLINE_DRAFT_KEY],
      dispatch,
    });
  },
};
