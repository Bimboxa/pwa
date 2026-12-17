import { QUICK_TEXT_SHAPE_CODES } from "../constants/quickTextShapeCodes";
import { getDefaultsForShape } from "../constants/drawingShapeConfig";

import {
  FILL_FIELDS,
  STROKE_FIELDS,
} from "Features/form/utils/styleFieldGroups";

// New template of a « Saisie rapide » line: the draft of the « Nouveau
// gabarit » form for the shape of the code, plus the code overrides and the
// colour of the line, and the default tool picked on the line when it is not
// the one of the code. `mainQtyKey` is always written: the default derived at
// read time is wrong for the shapes without a `type` mapping (RECTANGLE,
// POINT).
export default function buildQuickTextAnnotationTemplate({
  code,
  label,
  groupLabel,
  color,
  defaultTool,
}) {
  const config = QUICK_TEXT_SHAPE_CODES[code];
  if (!config) return null;

  const template = {
    label,
    drawingShape: config.drawingShape,
    isFromAnnotation: true,
    ...getDefaultsForShape(config.drawingShape),
    overrideFields: [...FILL_FIELDS, ...STROKE_FIELDS],
    ...(config.overrides ?? {}),
    mainQtyKey: config.mainQtyKey,
  };
  if (groupLabel) template.groupLabel = groupLabel;
  if (
    defaultTool &&
    defaultTool !== config.defaultToolKey &&
    config.toolKeys?.includes(defaultTool)
  )
    template.defaultTool = defaultTool;
  if (color) config.colorFields.forEach((field) => (template[field] = color));

  return template;
}
