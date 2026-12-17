import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";

import { getDrawingToolsByShape } from "Features/mapEditor/constants/drawingTools.jsx";
import { pickDrawingTool } from "Features/mapEditor/utils/filterDrawingToolsForEditor";
import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";

import {
  PENCIL_DRAWING_SHAPE,
  PENCIL_SESSION_KEY,
  filterPencilTools,
} from "../constants/pencilTools";

// « Crayon » (hotkey D): arm a templateless line draft flagged `isPencil`.
// Twin of startTemplatelessDraw, with the pencil's own tool group and session
// key — the « D » remembered shape of the Dessin commands is left untouched.
// options.threed: started from the 3D editor (its line tools only).
export default function startPencilDraw(
  dispatch,
  state,
  { threed = false } = {}
) {
  const tools = filterPencilTools(
    getDrawingToolsByShape(PENCIL_DRAWING_SHAPE, {
      editor: threed ? "3D" : "2D",
      templateless: true,
    })
  );
  const activeTool = pickDrawingTool(tools, [
    state.mapEditor.selectedToolKeyByTemplateId?.[PENCIL_SESSION_KEY],
  ]);
  if (!activeTool) return;

  const draft = getTemplatelessDraft(
    PENCIL_DRAWING_SHAPE,
    state.mapEditor.draftPropsByTemplateId?.[PENCIL_SESSION_KEY],
    { drawn: true }
  );
  draft.isPencil = true;

  dispatch(
    setNewAnnotation(
      activeTool.annotationType
        ? { ...draft, type: activeTool.annotationType }
        : draft
    )
  );
  dispatch(setEnabledDrawingMode(activeTool.drawingMode ?? activeTool.key));
}
