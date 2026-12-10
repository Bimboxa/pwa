// "Bande" of a STRIP annotation (POLYLINE templates): the band drawn as a
// structural support symbol — a thick director line with a pattern across the
// band width — instead of the filled ribbon.
//
// Stored as ONE object, `band`:
// - style: "NONE" | "HATCH_45" | "HATCH_90" | "HATCH_135" | "DOTS" — NONE keeps
//   the filled ribbon; the hatch angle is measured from the band direction;
// - outward: boolean — the pattern side is derived at read time so it points
//   away from the surface the band runs along (getStripOutwardOrientation).
//
// Resolution, per key: annotation own value ?? template value ?? app default
// — the same READ-TIME model as the border (getAnnotationBorderConfig). The
// padlock ("band" in overrideFields) swaps the whole object for the
// template's through the generic loop of
// getAnnotationPropsFromAnnotationTemplateProps.
//
// Pure, node-testable.

export const BAND_FIELDS = ["band"];

// Drawing shapes whose template offers the section, annotation types that
// render it (one POLYLINE template draws both POLYLINE and STRIP rows).
export const BAND_DRAWING_SHAPES = ["POLYLINE"];
export const BAND_ANNOTATION_TYPES = ["STRIP"];

export const BAND_STYLE_NONE = "NONE";
export const BAND_STYLES = [
  "NONE",
  "HATCH_45",
  "HATCH_90",
  "HATCH_135",
  "DOTS",
];

export const DEFAULT_BAND_STYLE = BAND_STYLE_NONE;
export const DEFAULT_BAND_OUTWARD = false;

function parseBand(raw) {
  return {
    style: BAND_STYLES.includes(raw?.style) ? raw.style : undefined,
    outward: typeof raw?.outward === "boolean" ? raw.outward : undefined,
  };
}

export function hasOwnBandValue(annotation) {
  return Object.values(parseBand(annotation?.band)).some(
    (value) => value !== undefined
  );
}

export function isBandLocked(overrideFields) {
  return (
    Array.isArray(overrideFields) &&
    BAND_FIELDS.every((f) => overrideFields.includes(f))
  );
}

// { style, outward } of an annotation (or of a template, passed as the
// annotation).
export default function getAnnotationBandConfig(annotation) {
  const own = parseBand(annotation?.band);
  const template = parseBand(
    (annotation?.annotationTemplateProps ?? annotation?.annotationTemplate)
      ?.band
  );
  return {
    style: own.style ?? template.style ?? DEFAULT_BAND_STYLE,
    outward: own.outward ?? template.outward ?? DEFAULT_BAND_OUTWARD,
  };
}

// True when the annotation is a STRIP drawn with a band pattern.
export function hasBandPattern(annotation) {
  return (
    BAND_ANNOTATION_TYPES.includes(annotation?.type) &&
    getAnnotationBandConfig(annotation).style !== BAND_STYLE_NONE
  );
}
