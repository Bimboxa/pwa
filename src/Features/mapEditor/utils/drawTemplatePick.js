import { isTemplatelessAnnotation } from "Features/annotations/utils/templatelessAnnotations";

// ---------------------------------------------------------------------------
// « Gabarit » of the first click (drawing helper, hotkey G) — pure helpers.
//
// While a line / surface / pencil is drawn WITHOUT template, the annotation
// under the first click is remembered; with the switch on, the draft takes
// its template (or, for a templateless annotation, its style) and its type —
// e.g. to extend an existing annotation. Switch off: the default draft is
// back. State and effects: hooks/useDrawTemplatePick.js.
// ---------------------------------------------------------------------------

export const TEMPLATE_PICK_HOTKEY = "G";

// Annotation types drawn as a path of points: the only ones a line / surface
// draw in progress can turn into.
export const TEMPLATE_PICK_TYPES = ["POLYLINE", "POLYGON", "STRIP"];

const CLICK_MODES = ["CLICK", "POLYLINE_CLICK", "POLYGON_CLICK", "STRIP"];
const SEGMENT_MODES = ["SEGMENT", "POLYLINE_SEGMENT", "STRIP_SEGMENT"];

// Drawing modes offering the section: the click-drawn paths and the two-click
// segments.
export const TEMPLATE_PICK_DRAWING_MODES = [...CLICK_MODES, ...SEGMENT_MODES];

// A draft the section is offered for: a scope-level templateless line /
// surface (« Dessiner — Ligne / Surface » commands, « Crayon »).
export function isTemplatePickDraft(draft) {
  return (
    isTemplatelessAnnotation(draft) &&
    !draft.annotationTemplateId &&
    !draft.listingId &&
    !draft.isLevelPlane &&
    !draft.commitInterceptor &&
    TEMPLATE_PICK_TYPES.includes(draft.type)
  );
}

// An annotation whose template / type a draw can take.
export function isTemplatePickSourceAnnotation(annotation) {
  if (!annotation || !TEMPLATE_PICK_TYPES.includes(annotation.type)) {
    return false;
  }
  if (annotation.isLevelPlane || annotation.isOpening) return false;
  if (annotation.drawingShape === "OPENING") return false;
  return Boolean(
    annotation.annotationTemplateId || isTemplatelessAnnotation(annotation)
  );
}

export function selectTemplatePickOffered(state) {
  const { enabledDrawingMode, templatePickBase } = state.mapEditor;
  if (!TEMPLATE_PICK_DRAWING_MODES.includes(enabledDrawingMode)) return false;
  // Applied: the draft is no longer templateless, the section stays.
  if (templatePickBase) return true;
  return isTemplatePickDraft(state.annotations.newAnnotation);
}

// The annotation under the first point of the draw: the owner of the vertex
// it snapped on, else of the segment it snapped on, else the first annotation
// hit under the click (`hitIds`, topmost first).
export function findTemplatePickSourceAnnotation({
  firstPoint,
  annotations,
  hitIds,
}) {
  const candidates = (annotations ?? []).filter(isTemplatePickSourceAnnotation);
  const pointId = firstPoint?.existingPointId;
  if (pointId) {
    const owner = candidates.find((a) =>
      a.points?.some((p) => p.id === pointId)
    );
    if (owner) return owner;
  }
  const segmentOwnerId = firstPoint?.snapSegment?.annotationId;
  if (segmentOwnerId) {
    const owner = candidates.find((a) => a.id === segmentOwnerId);
    if (owner) return owner;
  }
  for (const id of hitIds ?? []) {
    const hit = candidates.find((a) => a.id === id);
    if (hit) return hit;
  }
  return null;
}

// Drawing mode of the draft once it takes `type`: the same gesture family as
// the mode in progress (the points already placed are kept). A surface has no
// two-click tool: it is drawn by clicks.
export function getTemplatePickDrawingMode(currentMode, type) {
  if (type === "POLYGON") return "POLYGON_CLICK";
  const isSegment = SEGMENT_MODES.includes(currentMode);
  if (type === "STRIP") return isSegment ? "STRIP_SEGMENT" : "STRIP";
  return isSegment ? "POLYLINE_SEGMENT" : "POLYLINE_CLICK";
}

// Identity of an applied draft: tells whether the draft in the store is still
// the one the section armed (another tool may have replaced it meanwhile).
export function getTemplatePickAppliedKey(draft) {
  return draft?.annotationTemplateId ?? `TEMPLATELESS:${draft?.type}`;
}
