import { getToolsForShape } from "Features/annotations/constants/drawingShapeConfig";
import { getDrawingToolByKey } from "Features/mapEditor/constants/drawingTools";
import { isMeshBrushDrawingMode } from "Features/meshPaint/utils/meshBrushTools";
import {
  isFaceCutDrawingMode,
  isFaceCutPathMode,
} from "Features/threedFaceCut/utils/faceCutTools";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

// Tool keys whose drawing state can be fulfilled by the 3D face-drawing mode.
// Openings (OPENING_SEGMENT, CUT_*) have their own tool keys and are excluded
// on purpose — their commit semantics are 2D-only. The band tools (STRIP,
// STRIP_SEGMENT) are line tools here: a STRIP draft is drawn like a line, its
// band previewed along the path (isStripDraftFor3d). The
// « Pinceau » (MESH_BRUSH) and its walk-mode twin « 1ère personne » are
// excluded too: they ride the same bridge (selectIsMeshBrushActive) but
// paint parts instead of drawing vertices.
const FACE_DRAW_TOOL_KEYS = new Set(
  [...getToolsForShape("POLYGON"), ...getToolsForShape("POLYLINE")].filter(
    (key) => !isMeshBrushDrawingMode(key)
  )
);

// Tool keys of a RULER draft (templateRulerDrawSelectors.RULER_DRAWING_MODES).
const RULER_TOOL_KEYS = new Set(
  getToolsForShape("RULER").map(
    (key) => getDrawingToolByKey(key)?.drawingMode ?? key
  )
);

// A line draft of the 3D editor: a POLYLINE, or the band (STRIP) drawn on the
// same point-by-point flows.
export function isLineDraftType(type) {
  return type === "POLYLINE" || type === "STRIP";
}

// A band (STRIP, not an opening) drawn in the 3D editor: the line flows, plus
// the band preview and the S side flip (DrawingOverlayThreed,
// useDrawingPointerHandlers).
export function isStripDraftFor3d(na, enabledDrawingMode) {
  return (
    na?.type === "STRIP" &&
    !na?.isOpening &&
    FACE_DRAW_TOOL_KEYS.has(enabledDrawingMode)
  );
}

export function selectIsThreedStripDraw(s) {
  return (
    isStripDraftFor3d(
      s.annotations.newAnnotation,
      s.mapEditor.enabledDrawingMode
    ) &&
    s.viewers.selectedViewerKey === "MAP" &&
    isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );
}

// Template-driven 3D face drawing is fully derived state: the template row
// click in PopperMapListings dispatches the regular 2D drawing state
// (newAnnotation + enabledDrawingMode); when the Dessin module is toggled to
// its 3D editor, that same state requests the 3D face-drawing mode instead.
// Mirrors selectIsObject3DPlacementActive.
// Template-less drawing: the "Dessin" tool (startTemplatelessDraw) of the
// Dessin module, shown in its 3D editor — started there or carried over from
// the 2D editor, like a template draft. Same machinery as the template face
// draw; only the commit differs (template-less annotations, or a cut of the
// selected face — see useDrawingPointerHandlers). Nothing on the draft marks
// it as 3D: what it commits is decided at commit time.
export function isTemplatelessDraft(newAnnotation) {
  return Boolean(
    newAnnotation?.isTemplateless && !newAnnotation?.annotationTemplateId
  );
}

export function selectIsThreedTemplatelessDrawActive(s) {
  const na = s.annotations.newAnnotation;
  return (
    isTemplatelessDraft(na) &&
    (na.type === "POLYGON" || isLineDraftType(na.type)) &&
    !na.isOpening &&
    FACE_DRAW_TOOL_KEYS.has(s.mapEditor.enabledDrawingMode) &&
    s.viewers.selectedViewerKey === "MAP" &&
    isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );
}

// "Coupe face" tool (FACE_CUT group) armed in the Dessin module's 3D editor:
// the same machinery draws the cutting path (see useDrawingPointerHandlers).
export function selectIsFaceCutDrawActive(s) {
  return (
    isFaceCutDrawingMode(s.mapEditor.enabledDrawingMode) &&
    s.viewers.selectedViewerKey === "MAP" &&
    isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );
}

// DISC draft: only its centre / radius tool has a 3D flow (2 clicks on the
// centre's plane — useDrawingPointerHandlers / DrawingOverlayThreed).
export function isDiscDraftFor3d(na, enabledDrawingMode) {
  return na?.type === "DISC" && enabledDrawingMode === "POLYGON_CIRCLE_RADIUS";
}

// POINT draft (POINT template row, ONE_CLICK tool): one click on the snap
// cascade of the drawing (plan, face, vertex, edge) creates the annotation
// — commitDrawnPointService —, the tool staying armed for the next point.
export function isPointDraftFor3d(na, enabledDrawingMode) {
  return (
    na?.type === "POINT" &&
    enabledDrawingMode === "ONE_CLICK" &&
    Boolean(na?.annotationTemplateId)
  );
}

// REVOLUTION_AXIS draft (the "Axe de révolution" row / A): a template-less
// draft on the same two-click flow as the disc — centre on a HORIZONTAL base
// map plane, then a rim point on that plane (radius + diameter direction).
// Requested through selectIsRevolutionAxisDrawThreedActive.
export function isRevolutionAxisDraftFor3d(na, enabledDrawingMode) {
  return (
    na?.type === "REVOLUTION_AXIS" &&
    enabledDrawingMode === "REVOLUTION_AXIS_PLAN"
  );
}

// POLYLINE / POLYGON draft (template or "Dessin") on its centre / radius
// circle tool: the disc's two clicks — centre, then a rim point on the
// centre's plane — committed as the 2D circle encoding (4 points S-C-S-C).
export function isCircleRadiusDraftFor3d(na, enabledDrawingMode) {
  if ((na?.type !== "POLYLINE" && na?.type !== "POLYGON") || na?.isOpening)
    return false;
  return (
    enabledDrawingMode === "POLYLINE_CIRCLE_RADIUS" ||
    enabledDrawingMode === "POLYGON_CIRCLE_RADIUS"
  );
}

// A line (POLYLINE template, or the "Dessin" tool on its line type) drawn
// click by click in the 3D editor — not a segment / rectangle / circle /
// opening:
// the drafts the arc toggle (T) and the « Points coplanaires » switch apply
// to (useDrawingPointerHandlers, DrawingOverlayThreed, drawing helper).
export function isPolylineClickDraftFor3d(na, enabledDrawingMode) {
  if ((!isLineDraftType(na?.type) && na?.type !== "CUT_LINE") || na?.isOpening)
    return false;
  if (!FACE_DRAW_TOOL_KEYS.has(enabledDrawingMode)) return false;
  const behavior = getDrawingToolByKey(enabledDrawingMode)?.behavior;
  return (
    behavior !== "SEGMENT" &&
    behavior !== "RECTANGLE" &&
    behavior !== "CIRCLE_RADIUS"
  );
}

export function selectIsThreedPolylineClickDraw(s) {
  return (
    isPolylineClickDraftFor3d(
      s.annotations.newAnnotation,
      s.mapEditor.enabledDrawingMode
    ) &&
    (s.viewers.selectedViewerKey === "MAP" || isCutLineDraft(s)) &&
    isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );
}

// Cut line of the Maillage module (Features/threedCutLines): the
// DRAW_CUT_LINE command arms a template-less CUT_LINE draft on the click
// polyline mode. Allowed in the Maillage module (its home) and in the
// Dessin module's 3D editor — a 3D-family editor is required either way.
export function isCutLineDraft(s) {
  const na = s.annotations.newAnnotation;
  return (
    isTemplatelessDraft(na) &&
    na.type === "CUT_LINE" &&
    FACE_DRAW_TOOL_KEYS.has(s.mapEditor.enabledDrawingMode)
  );
}

export function selectIsCutLineDrawActive(s) {
  return (
    isCutLineDraft(s) &&
    (s.viewers.selectedViewerKey === "MESHES" ||
      s.viewers.selectedViewerKey === "MAP") &&
    isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );
}

// « Plan de coupe » (DRAW_CUT_PLANE): a CUT_LINE draft flagged `cutPlane` —
// the two clicks define the axis of the cut planes instead of a line. It is
// a cut line draft too (same bridge, snaps, axis lock): UI consumers test
// the plane BEFORE the line.
export function isCutPlaneDraft(s) {
  return isCutLineDraft(s) && Boolean(s.annotations.newAnnotation?.cutPlane);
}

export function selectIsCutPlaneDrawActive(s) {
  return isCutPlaneDraft(s) && selectIsCutLineDrawActive(s);
}

// « Coupe par angle » (DRAW_CUT_ANGLE): a cut plane draft of kind "ANGLE" —
// three clicks (pivot, reference, angle) define half-planes turning around
// a user axis. It is a cut plane draft too: UI consumers test the angle
// BEFORE the plane.
export const CUT_PLANE_KIND_ANGLE = "ANGLE";

export function isCutAngleDraft(s) {
  return (
    isCutPlaneDraft(s) &&
    s.annotations.newAnnotation?.cutPlaneKind === CUT_PLANE_KIND_ANGLE
  );
}

export function selectIsCutAngleDrawActive(s) {
  return isCutAngleDraft(s) && selectIsCutLineDrawActive(s);
}

// The arrow-key axis lock (↑ → ↓ force the next point on a user axis, ←
// releases — useDrawingPointerHandlers / DrawingOverlayThreed) applies to
// the point-by-point 3D flows anchored on a last vertex: a line / polygon
// (template or "Dessin"), a cote, a ruler, the "Coupe face" segment /
// polyline (the axis rabatted into the face's plane — DrawingOverlayThreed).
// Not the rectangles (the second corner lives on the anchor's plan), the
// disc / revolution axis (rim on the centre's plane), the face axis cuts
// (H / V, no vertex drawn), the brush, nor the OBJECT_3D placement — and
// not in walk mode, whose arrows move the walker. Shown in the drawing
// helper on the same condition.
export function selectIsThreedAxisLockAvailable(s) {
  if (!isThreedFamilyViewerKey(selectEffectiveViewerKey(s))) return false;
  if (s.threedEditor.walkMode?.active) return false;
  // The cut line (Maillage module) is a click flow too.
  if (isCutLineDraft(s)) return true;
  if (s.viewers.selectedViewerKey !== "MAP") return false;
  const mode = s.mapEditor.enabledDrawingMode;
  if (isFaceCutDrawingMode(mode)) return isFaceCutPathMode(mode);
  const na = s.annotations.newAnnotation;
  // Cote / ruler modes: their own selectors import this module, hence the
  // inline checks (templateCoteDrawSelectors / templateRulerDrawSelectors).
  if (na?.type === "COTE") return mode === "COTE_TWO_CLICK";
  if (na?.type === "RULER") return RULER_TOOL_KEYS.has(mode);
  if (!FACE_DRAW_TOOL_KEYS.has(mode)) return false;
  if (na?.isOpening) return false;
  if (na?.type !== "POLYGON" && !isLineDraftType(na?.type)) return false;
  const behavior = getDrawingToolByKey(mode)?.behavior;
  return behavior !== "RECTANGLE" && behavior !== "CIRCLE_RADIUS";
}

export function selectIsTemplateFaceDrawActive(s) {
  const na = s.annotations.newAnnotation;
  return (
    ((FACE_DRAW_TOOL_KEYS.has(s.mapEditor.enabledDrawingMode) &&
      (na?.type === "POLYGON" ||
        isLineDraftType(na?.type) ||
        isDiscDraftFor3d(na, s.mapEditor.enabledDrawingMode))) ||
      isPointDraftFor3d(na, s.mapEditor.enabledDrawingMode)) &&
    !na?.isOpening &&
    Boolean(na?.annotationTemplateId) &&
    isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );
}
