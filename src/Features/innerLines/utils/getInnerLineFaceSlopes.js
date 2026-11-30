import getPolygonSlope from "Features/annotations/utils/getPolygonSlope";
import partitionPolygonByInnerGraph from "Features/geometry/utils/partitionPolygonByInnerGraph";

import getInnerLineEdges from "./getInnerLineEdges";

// Slope of each face of a POLYGON split by its inner lines (2D slope arrows).
//
//   - annotation: the RESOLVED polygon (points / innerPoints in image pixels,
//     heights in meters on their refs)
//   - meterByPx: scale of the base map
//
// Returns one entry per sloped face:
//   { x, y, dirX, dirY, slopePct }
// (x, y): centre of the face in pixels; (dirX, dirY): unit DOWNHILL vector
// in pixel space and slopePct, as getPolygonSlope returns them (best-fit
// plane of the face vertices — exact on a planar face). Flat faces are left
// out. [] without inner lines, without a scale or when the faces cannot be
// built.
export default function getInnerLineFaceSlopes({ annotation, meterByPx }) {
  if (!(meterByPx > 0)) return [];
  const edges = getInnerLineEdges(annotation);
  if (edges.length === 0) return [];
  const hasXY = (p) => typeof p?.x === "number" && typeof p?.y === "number";
  const part = partitionPolygonByInnerGraph({
    contour: (annotation.points || []).filter(hasXY),
    innerPoints: (annotation.innerPoints || []).filter(hasXY),
    edges,
  });
  if (!part) return [];

  const out = [];
  for (const ring of part.faces) {
    // Top height of a vertex: both offsets (triangulateAnnotationGeometry).
    const vertices = [...new Set(ring)].map((p) => ({
      x: p.x,
      y: p.y,
      offsetTop: (p.offsetTop ?? 0) + (p.offsetBottom ?? 0),
    }));
    const slope = getPolygonSlope({ points: vertices, meterByPx });
    if (!slope) continue;
    const centre = ringCentroid(ring);
    if (!centre) continue;
    out.push({ ...centre, ...slope });
  }
  return out;
}

// Area centroid of a ring (a segment walked twice adds nothing).
function ringCentroid(ring) {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const cross = a.x * b.y - b.x * a.y;
    area += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(area) < 1e-12) return null;
  return { x: cx / (3 * area), y: cy / (3 * area) };
}
