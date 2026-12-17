import { getStripWidthPx } from "../../annotations/utils/convertStripPolyline.js";
import getHostPartScopeSegments from "../../hostParts/utils/getHostPartScopeSegments.js";
import buildHostPartsModel from "../../hostParts/utils/buildHostPartsModel.js";
import { getBrushHostTemplateIds } from "../../hostParts/utils/isBrushHostCandidate.js";
import isHostPartAnnotation from "../../hostParts/utils/isHostPartAnnotation.js";
import { EDGE_SCOPE_MODES } from "../../meshPaint/constants/edgeScopeModes.js";

// LINE hosts of the 2D brush armed with a Ligne template (see ../README.md):
// the POLYLINE / STRIP annotations whose segments a click can paint.

export const BRUSH_LINE_TYPES = ["POLYLINE", "STRIP"];

export const isBrushLineType = (type) => BRUSH_LINE_TYPES.includes(type);

// Displayed line the brush of `template` can paint a segment of (resolved
// annotation). Left out: a line already carrying the template (nothing to
// do: no duplicate, no conversion onto itself), the parts painted on a
// polygon (derived, locked rows — the brush reaches their host), the
// imported vectors of the base map (own click) and the read-only pseudo
// rows. « Hôtes du pinceau » of the template applies as for polygons.
export function isBrushLineHost(annotation, template) {
  if (!annotation || !template) return false;
  if (!isBrushLineType(annotation.type)) return false;
  if (
    annotation.hidden ||
    annotation.isMesh3d ||
    annotation.isForeignFootprint ||
    annotation.isMeshCell ||
    annotation._layerStacked ||
    annotation.isBaseMapAnnotation ||
    isHostPartAnnotation(annotation)
  )
    return false;
  if (annotation.annotationTemplateId === template.id) return false;
  const allowed = getBrushHostTemplateIds(template);
  return !allowed.length || allowed.includes(annotation.annotationTemplateId);
}

// Model of a host of the brush, in buildHostPartsModel's form: a POLYGON
// (its contour, openings, inner lines), or a line — its vertices as the
// `contour`, flagged `isPolyline` (no zone) and `isOpen` (no closing edge
// unless closeLine). The points of a STRIP are one EDGE of its band.
export function buildBrushHostModel(annotation, positions = null) {
  if (!isBrushLineType(annotation?.type))
    return buildHostPartsModel(annotation, positions);
  const contour = (annotation.points ?? [])
    .map((ref) => {
      if (!ref?.id) return null;
      const pos = positions ? positions.get(ref.id) : ref;
      if (!Number.isFinite(pos?.x) || !Number.isFinite(pos?.y)) return null;
      const point = { id: ref.id, x: pos.x, y: pos.y };
      // "circle": the through point of an arc
      if (ref.type) point.type = ref.type;
      return point;
    })
    .filter(Boolean);
  if (contour.length < 2) return null;
  return {
    contour,
    cuts: [],
    innerPoints: [],
    lines: [],
    isPolyline: true,
    isOpen: !annotation.closeLine || contour.length < 3,
  };
}

// Segments ONE click covers under the edge scope, the clicked one first:
// - polygon: getHostPartScopeSegments (segment / loop / every edge);
// - line: the clicked segment — with the other half of its arc —, else the
//   whole line.
export function getBrushScopeSegments(
  segments,
  clickedKey,
  edgeScopeMode,
  model
) {
  if (!model?.isPolyline)
    return getHostPartScopeSegments(segments, clickedKey, edgeScopeMode);
  const list = segments ?? [];
  const clicked = list.find((segment) => segment.key === clickedKey);
  if (!clicked) return [];
  if (edgeScopeMode !== EDGE_SCOPE_MODES.SEGMENT)
    return [clicked, ...list.filter((segment) => segment !== clicked)];
  const controlIds = new Set(
    model.contour.filter((p) => p.type === "circle").map((p) => p.id)
  );
  const controlId = [clicked.startPointId, clicked.endPointId].find((id) =>
    controlIds.has(id)
  );
  if (!controlId) return [clicked];
  return [
    clicked,
    ...list.filter(
      (segment) =>
        segment !== clicked &&
        (segment.startPointId === controlId || segment.endPointId === controlId)
    ),
  ];
}

// How far (model units: pixels of the resolved annotation) the drawn body of
// a line host reaches from its points: the full width of a band (its points
// are one edge), half the width of a thick (CM) line.
export function getBrushLineReachPx(annotation, meterByPx) {
  if (annotation?.type === "STRIP")
    return getStripWidthPx(annotation, meterByPx);
  if (annotation?.type === "POLYLINE" && annotation.strokeWidthUnit === "CM")
    return getStripWidthPx(annotation, meterByPx) / 2;
  return 0;
}
