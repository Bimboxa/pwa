// Tools of the business-object picking mode (businessObjectsSlice): what a
// click on the plan links to the armed object, from the widest to the most
// precise.
export const LINK_TOOL = {
  TEMPLATE: "TEMPLATE", // the whole template of the clicked annotation
  ANNOTATION: "ANNOTATION", // the clicked annotation
  PART: "PART", // brush: one face / edge of the annotation
  // not a picking tool: applies at once to the editor's selection
  SELECTION: "SELECTION",
};

// Key of a link tool WITH its flavour and, for the brush, its part type —
// one entry of constants/linkTools (the tools menu of an object's row):
// "<LINK | EXCLUDE>:<TEMPLATE | ANNOTATION | FACE | EDGE>".
export function getLinkToolKey({ mode, byTemplate, partType } = {}) {
  const flavour = mode === "EXCLUDE" ? "EXCLUDE" : "LINK";
  const target =
    partType === "FACE" || partType === "EDGE"
      ? partType
      : byTemplate
        ? "TEMPLATE"
        : "ANNOTATION";
  return `${flavour}:${target}`;
}

export const DEFAULT_LINK_TOOL_KEY = "LINK:ANNOTATION";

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
