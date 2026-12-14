// Tools of the business-object picking mode (businessObjectsSlice): what a
// click on the plan links to the armed object, from the widest to the most
// precise.
export const LINK_TOOL = {
  TEMPLATE: "TEMPLATE", // the whole template of the clicked annotation
  ANNOTATION: "ANNOTATION", // the clicked annotation
  PART: "PART", // brush: one face / edge of the annotation
};

// Part type of the armed link brush — "FACE" | "EDGE" | null (brush off, or
// no object armed).
export function selectLinkBrushPartType(state) {
  const s = state.businessObjects;
  return s.linkingBusinessObjectId ? (s.linkingPartType ?? null) : null;
}

// Tool of the armed picking mode (null: no object armed).
export function selectLinkingTool(state) {
  const s = state.businessObjects;
  if (!s.linkingBusinessObjectId) return null;
  if (s.linkingPartType) return LINK_TOOL.PART;
  return s.linkingByTemplate ? LINK_TOOL.TEMPLATE : LINK_TOOL.ANNOTATION;
}
