import {
  getConfigurableProps,
  getDefaultsForShape,
  resolveDrawingShapeFromType,
} from "../constants/drawingShapeConfig";

// Annotation types that never become a template: they belong to a scope + a
// base map (cut lines, revolution helpers, section marks, detail frames).
const SHAPES_WITHOUT_TEMPLATE = new Set([
  "CUT_LINE",
  "REVOLUTION_AXIS",
  "REVOLUTION_AXIS_PLACEMENT",
  "BASE_MAP_LINK",
  "DETAIL",
]);

// Template-level props kept on top of the shape's configurable props.
const EXTRA_KEYS = ["height", "isExt", "mainQtyKey"];

// Drawing shape of the template an annotation can be turned into, or null
// when the annotation has no template form (block instance, cut line, ...).
export function getTemplateDrawingShapeFromAnnotation(annotation) {
  const shape = resolveDrawingShapeFromType(annotation?.type);
  if (!shape || SHAPES_WITHOUT_TEMPLATE.has(shape)) return null;
  return shape;
}

// « Annotation → Modèle »: the draft of a new annotation template pre-filled
// from an annotation (`templateDefaults` of DialogCreateAnnotationTemplate).
//
// `annotation` is the RESOLVED row (useAnnotationsV2): its style already
// reflects the values locked by its current template, so the draft matches
// what is on screen. Only template-level props are copied — never the
// geometry (points / bbox / rotation / offsetZ), ids or read-time fields.
// Returns null when the annotation has no template form.
export default function getAnnotationTemplateDraftFromAnnotation(annotation) {
  const drawingShape = getTemplateDrawingShapeFromAnnotation(annotation);
  if (!drawingShape) return null;

  const draft = { drawingShape, ...getDefaultsForShape(drawingShape) };

  for (const key of [...getConfigurableProps(drawingShape), ...EXTRA_KEYS]) {
    const value = annotation[key];
    if (value === undefined || value === null) continue;
    draft[key] = value;
  }

  // A filled label keeps « Créer » enabled as soon as the dialog opens.
  draft.label =
    annotation.label?.trim() ||
    annotation.templateLabel?.trim() ||
    annotation.annotationTemplate?.label?.trim() ||
    "Nouveau modèle";

  return draft;
}
