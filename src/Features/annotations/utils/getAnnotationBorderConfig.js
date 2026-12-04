// "Bordure" of a surface (POLYGON / RECTANGLE templates and annotations): the
// contour drawn in its own colour and width instead of the default one (the
// fill colour, hairline).
//
// Stored as ONE object, `border`:
// - enabled: boolean — off: the default contour is kept;
// - type: "SOLID" | "DASHED" — line style;
// - color: string (hex);
// - width: number — screen pixels (2D: non-scaling stroke, 3D: fat line).
//
// Resolution, per key: annotation own value ?? template value ?? app default
// — the same READ-TIME model as the offset line
// (getAnnotationOffsetLineConfig): the template value is not seeded at
// creation, so editing the template propagates to every annotation without
// its own value. The padlock ("border" in overrideFields) swaps the whole
// object for the template's through the generic loop of
// getAnnotationPropsFromAnnotationTemplateProps.
//
// Pure, node-testable.

export const BORDER_FIELDS = ["border"];

// Drawing shapes whose template offers the section, annotation types that
// render it. A plate of « Calepinage surface » is a POLYGON carrying a
// RECTANGLE template.
export const BORDER_DRAWING_SHAPES = ["POLYGON", "RECTANGLE"];
export const BORDER_ANNOTATION_TYPES = ["POLYGON", "RECTANGLE"];

export const DEFAULT_BORDER_ENABLED = false;
export const DEFAULT_BORDER_TYPE = "SOLID";
export const DEFAULT_BORDER_COLOR = "#000000";
export const DEFAULT_BORDER_WIDTH_PX = 2;

function parseBoolean(raw) {
  return typeof raw === "boolean" ? raw : undefined;
}

function parseType(raw) {
  return raw === "SOLID" || raw === "DASHED" ? raw : undefined;
}

function parseColor(raw) {
  return typeof raw === "string" && raw.trim() ? raw : undefined;
}

function parsePositive(raw) {
  if (raw === null || raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function parseBorder(raw) {
  return {
    enabled: parseBoolean(raw?.enabled),
    type: parseType(raw?.type),
    color: parseColor(raw?.color),
    width: parsePositive(raw?.width),
  };
}

export function hasOwnBorderValue(annotation) {
  return Object.values(parseBorder(annotation?.border)).some(
    (value) => value !== undefined
  );
}

export function isBorderLocked(overrideFields) {
  return (
    Array.isArray(overrideFields) &&
    BORDER_FIELDS.every((f) => overrideFields.includes(f))
  );
}

// { enabled, type, color, width } of an annotation (or of a template, passed as
// the annotation).
export default function getAnnotationBorderConfig(annotation) {
  const own = parseBorder(annotation?.border);
  const template = parseBorder(
    (annotation?.annotationTemplateProps ?? annotation?.annotationTemplate)
      ?.border
  );
  return {
    enabled: own.enabled ?? template.enabled ?? DEFAULT_BORDER_ENABLED,
    type: own.type ?? template.type ?? DEFAULT_BORDER_TYPE,
    color: own.color ?? template.color ?? DEFAULT_BORDER_COLOR,
    width: own.width ?? template.width ?? DEFAULT_BORDER_WIDTH_PX,
  };
}
