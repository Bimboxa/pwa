import { getValidInnerLines } from "../../innerLines/utils/getInnerLineEdges.js";

// Geometry model of a POLYGON host, the input of computePolygonZones /
// getPolygonSegments:
//
//   { contour: [{id, x, y, type?}], cuts: [[{id, x, y, type?}]],
//     innerPoints: [{id, x, y}], lines: [{id, a, b}] }
//
// `annotation` is either the RESOLVED row of the editor (refs carrying their
// pixel x / y) or the raw Dexie row with `positions` = Map(pointId → {x, y})
// read from db.points (normalized). A ref without a position is skipped.
// Returns null when the contour is not a polygon.
export default function buildHostPartsModel(annotation, positions = null) {
  if (!annotation) return null;
  const locate = (ref) => {
    if (!ref?.id) return null;
    const pos = positions ? positions.get(ref.id) : ref;
    if (!Number.isFinite(pos?.x) || !Number.isFinite(pos?.y)) return null;
    const point = { id: ref.id, x: pos.x, y: pos.y };
    if (ref.type) point.type = ref.type;
    return point;
  };
  const ring = (refs) => (refs ?? []).map(locate).filter(Boolean);

  const contour = ring(annotation.points);
  if (contour.length < 3) return null;
  const cuts = (annotation.cuts ?? [])
    .map((cut) => ring(cut?.points))
    .filter((cut) => cut.length >= 3);
  const innerPoints = ring(annotation.innerPoints).map(({ id, x, y }) => ({
    id,
    x,
    y,
  }));
  const lines = getValidInnerLines(annotation).map((line) => ({
    id: line.id,
    a: line.points[0].pointId,
    b: line.points[1].pointId,
  }));
  return { contour, cuts, innerPoints, lines };
}

// Every located vertex of the model, by id.
export function getModelPointsById(model) {
  const byId = new Map();
  if (!model) return byId;
  for (const p of model.innerPoints) byId.set(p.id, p);
  for (const cut of model.cuts) for (const p of cut) byId.set(p.id, p);
  for (const p of model.contour) byId.set(p.id, p);
  return byId;
}
