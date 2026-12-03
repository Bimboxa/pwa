import { resolveDrawingShape } from "Features/annotations/constants/drawingShapeConfig";
import { selectDrawingToolsEditor } from "Features/meshPaint/utils/meshBrushSelectors";
import { DRAWING_TOOLS_EDITOR_3D } from "Features/mapEditor/utils/filterDrawingToolsForEditor";

import { isSurfaceLayoutDrawingMode } from "../constants/surfaceLayoutConstants";

// « Calepinage surface » armed: the SURFACE_LAYOUT drawing mode, a draft
// carrying a RECTANGLE annotation template, in the Dessin module shown in
// its 3D editor. Leaving that context drops the flag; useTemplateFaceDrawBridge
// then disarms the tool (3D-only drawing mode).
export function selectIsSurfaceLayoutActive(s) {
  if (!isSurfaceLayoutDrawingMode(s.mapEditor.enabledDrawingMode)) return false;
  const na = s.annotations.newAnnotation;
  if (!na?.annotationTemplateId || na.isTemplateless) return false;
  if (resolveDrawingShape(na) !== "RECTANGLE") return false;
  return selectDrawingToolsEditor(s) === DRAWING_TOOLS_EDITOR_3D;
}

// Template of the armed tool (null when not active).
export function selectSurfaceLayoutTemplateId(s) {
  return selectIsSurfaceLayoutActive(s)
    ? s.annotations.newAnnotation.annotationTemplateId
    : null;
}
