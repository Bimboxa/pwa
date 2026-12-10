import { resolveDrawingShape } from "Features/annotations/constants/drawingShapeConfig";
import { getDrawingToolsByShape } from "Features/mapEditor/constants/drawingTools.jsx";

import { pickDrawingTool } from "./filterDrawingToolsForEditor";

// Type of the line annotation the « Pinceau » creates with a Ligne template:
// the one the template's « Outil par défaut » draws (a « Bande » tool →
// "STRIP", else "POLYLINE"). The brush itself is never a default tool, so
// the row click rule applies (template.defaultTool → first tool of the
// shape).
export default function getTemplateDefaultLineType(template) {
  const tools = getDrawingToolsByShape(resolveDrawingShape(template));
  const tool = pickDrawingTool(tools, [template?.defaultTool]);
  return tool?.annotationType === "STRIP" ? "STRIP" : "POLYLINE";
}
