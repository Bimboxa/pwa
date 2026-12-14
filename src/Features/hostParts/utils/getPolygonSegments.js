import { getModelPointsById } from "./buildHostPartsModel.js";
import { getBboxDiagonal, projectOnSegment } from "./hostPartGeometry.js";

import {
  HOST_PART_SOURCE_CONTOUR,
  HOST_PART_SOURCE_CUT,
  HOST_PART_SOURCE_INNER_LINE,
} from "../constants/hostPartConstants.js";

// SEGMENTS of a POLYGON host the 2D brush can pinch (« Partie » mode, line
// template): every edge of the contour, of the openings and every inner
// line. `model` = buildHostPartsModel(...).
//
// An edge of an opening is cut at the innerPoints lying on it (the ends of
// the inner lines stopping on the opening): each piece is its own segment,
// like the contour edges an inner line already splits.
//
// Returns [{ key, source, cutIndex?, innerLineId?, startPointId, endPointId,
//   a: {x, y}, b: {x, y} }] — `key` = the unordered pair of end ids.
export default function getPolygonSegments(model) {
  if (!model) return [];
  const segments = [];
  const seen = new Set();
  const push = (source, a, b, extra) => {
    if (!a || !b || a.id === b.id) return;
    const key = getSegmentKey(a.id, b.id);
    if (seen.has(key)) return;
    seen.add(key);
    segments.push({
      key,
      source,
      ...extra,
      startPointId: a.id,
      endPointId: b.id,
      a: { x: a.x, y: a.y },
      b: { x: b.x, y: b.y },
    });
  };

  const { contour, cuts, innerPoints, lines } = model;
  // model.isOpen: an open polyline (buildLinkHostModel) — no closing edge
  contour.forEach((a, i) => {
    if (model.isOpen && i === contour.length - 1) return;
    push(HOST_PART_SOURCE_CONTOUR, a, contour[(i + 1) % contour.length]);
  });

  const tolerance = getBboxDiagonal(contour) * 1e-6;
  cuts.forEach((cut, cutIndex) => {
    cut.forEach((a, i) => {
      const b = cut[(i + 1) % cut.length];
      const stops = [];
      for (const p of innerPoints) {
        const { t, distance } = projectOnSegment(p, a, b);
        if (distance <= tolerance && t > 0 && t < 1) stops.push({ t, p });
      }
      stops.sort((s1, s2) => s1.t - s2.t);
      const chain = [a, ...stops.map((s) => s.p), b];
      for (let k = 0; k + 1 < chain.length; k++)
        push(HOST_PART_SOURCE_CUT, chain[k], chain[k + 1], { cutIndex });
    });
  });

  const byId = getModelPointsById(model);
  for (const line of lines) {
    push(HOST_PART_SOURCE_INNER_LINE, byId.get(line.a), byId.get(line.b), {
      innerLineId: line.id,
    });
  }
  return segments;
}

export function getSegmentKey(idA, idB) {
  return idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;
}
