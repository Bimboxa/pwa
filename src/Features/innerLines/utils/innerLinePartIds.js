// Sub-selection part of an inner line: `${annotationId}::INNER_LINE::${lineId}`
// — keyed by the line id (not an index: lines are split / removed freely).
export const INNER_LINE_PART_TYPE = "INNER_LINE";

export function getInnerLinePartId(annotationId, lineId) {
  return `${annotationId}::${INNER_LINE_PART_TYPE}::${lineId}`;
}

// Line id of an inner-line part id, else null.
export function parseInnerLinePartId(partId) {
  const parts = String(partId || "").split("::");
  if (parts[1] !== INNER_LINE_PART_TYPE || !parts[2]) return null;
  return parts.slice(2).join("::");
}
