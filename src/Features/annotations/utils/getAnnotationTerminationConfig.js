// "Terminaison" of a POINT annotation: the point drawn as an end-support
// symbol — a short bar at 90° to the segment the point is connected to, with a
// pattern on the side away from the line — instead of the dot.
//
// Stored as ONE object, `termination`:
// - enabled: boolean — off: the regular point (circle / square);
// - style: "HATCH" | "DOTS".
//
// Resolution, per key: annotation own value ?? template value ?? app default
// (same READ-TIME model as getAnnotationBorderConfig). The padlock
// ("termination" in overrideFields) swaps the whole object for the template's.
//
// Pure, node-testable.

export const TERMINATION_FIELDS = ["termination"];

export const TERMINATION_DRAWING_SHAPES = ["POINT"];
export const TERMINATION_ANNOTATION_TYPES = ["POINT"];

export const TERMINATION_STYLES = ["HATCH", "DOTS"];

export const DEFAULT_TERMINATION_ENABLED = false;
export const DEFAULT_TERMINATION_STYLE = "HATCH";

function parseTermination(raw) {
  return {
    enabled: typeof raw?.enabled === "boolean" ? raw.enabled : undefined,
    style: TERMINATION_STYLES.includes(raw?.style) ? raw.style : undefined,
  };
}

export function hasOwnTerminationValue(annotation) {
  return Object.values(parseTermination(annotation?.termination)).some(
    (value) => value !== undefined
  );
}

export function isTerminationLocked(overrideFields) {
  return (
    Array.isArray(overrideFields) &&
    TERMINATION_FIELDS.every((f) => overrideFields.includes(f))
  );
}

// { enabled, style } of an annotation (or of a template, passed as the
// annotation).
export default function getAnnotationTerminationConfig(annotation) {
  const own = parseTermination(annotation?.termination);
  const template = parseTermination(
    (annotation?.annotationTemplateProps ?? annotation?.annotationTemplate)
      ?.termination
  );
  return {
    enabled: own.enabled ?? template.enabled ?? DEFAULT_TERMINATION_ENABLED,
    style: own.style ?? template.style ?? DEFAULT_TERMINATION_STYLE,
  };
}

// True when the annotation is a POINT drawn as a termination.
export function isTerminationPoint(annotation) {
  return (
    TERMINATION_ANNOTATION_TYPES.includes(annotation?.type) &&
    getAnnotationTerminationConfig(annotation).enabled
  );
}
