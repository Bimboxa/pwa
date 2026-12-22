import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";

import { getDrawingToolsByShape } from "Features/mapEditor/constants/drawingTools.jsx";
import { pickDrawingTool } from "Features/mapEditor/utils/filterDrawingToolsForEditor";
import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";

import {
  LEVEL_PLANE_DRAWING_SHAPE,
  LEVEL_PLANE_KIND_SURFACE,
  LEVEL_PLANE_SESSION_KEY,
  getLevelPlaneKind,
  getLevelPlaneStyle,
} from "./levelPlanePredicates";

// « Dessiner un plan de niveau »: arm a templateless surface draft flagged
// `isLevelPlane` — the regular surface tools (click by click, rectangle…),
// exactly as when drawing a surface. Twin of startPencilDraw, with its own
// session key: the « Surface » last-used tool / props and the remembered
// « Dessin » shape are left untouched.
// options.threed: started from the 3D editor (its surface tools only).
export default function startLevelPlaneDraw(
  dispatch,
  state,
  { threed = false } = {}
) {
  const tools = getDrawingToolsByShape(LEVEL_PLANE_DRAWING_SHAPE, {
    editor: threed ? "3D" : "2D",
    templateless: true,
  });
  const activeTool = pickDrawingTool(tools, [
    state.mapEditor.selectedToolKeyByTemplateId?.[LEVEL_PLANE_SESSION_KEY],
  ]);
  if (!activeTool) return;

  const remembered =
    state.mapEditor.draftPropsByTemplateId?.[LEVEL_PLANE_SESSION_KEY];
  const draft = getTemplatelessDraft(LEVEL_PLANE_DRAWING_SHAPE, remembered, {
    drawn: true,
  });
  const kind = remembered?.levelPlaneKind
    ? getLevelPlaneKind(remembered)
    : LEVEL_PLANE_KIND_SURFACE;
  Object.assign(draft, getLevelPlaneStyle(kind), {
    isLevelPlane: true,
    levelPlaneKind: kind,
    // a sheet: never extruded
    height: 0,
  });

  dispatch(
    setNewAnnotation(
      activeTool.annotationType
        ? { ...draft, type: activeTool.annotationType }
        : draft
    )
  );
  dispatch(setEnabledDrawingMode(activeTool.drawingMode ?? activeTool.key));
}
