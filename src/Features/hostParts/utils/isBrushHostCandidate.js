import isHostPartAnnotation from "./isHostPartAnnotation.js";

// Templates of the only hosts the brush of `template` may paint (advanced
// setting « Hôtes du pinceau » of the template) — [] = any polygon.
export function getBrushHostTemplateIds(template) {
  const ids = template?.brushHostTemplateIds;
  return Array.isArray(ids) ? ids.filter(Boolean) : [];
}

// Can `annotation` host a part painted with the armed `template` (2D brush,
// « Partie » mode)?
//
//   - the template lists its hosts (`brushHostTemplateIds`): only the
//     annotations of those templates — the parts already painted on the host
//     are then transparent to the brush, several templates stack on the same
//     host without a question;
//   - no list (default): any polygon, a painted part included (the brush
//     takes the topmost one under the cursor) — but a part painted with the
//     armed template itself: the brush looks through it, down to its host,
//     so a second click removes it instead of painting it onto itself.
export default function isBrushHostCandidate(annotation, template) {
  if (!annotation || !template) return false;
  const allowed = getBrushHostTemplateIds(template);
  if (allowed.length) return allowed.includes(annotation.annotationTemplateId);
  return !(
    isHostPartAnnotation(annotation) &&
    annotation.annotationTemplateId === template.id
  );
}
