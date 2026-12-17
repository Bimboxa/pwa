// Keeps a STRIP band on the same side when its line switches between open and
// closed.
//
// The `stripOrientation` sign does not mean the same thing in both states:
// - open line: positive = LEFT of travel (normal (-uy, ux)), as
//   offsetPolylineAsPolygons;
// - closed line: positive = OUTWARD, whatever the drawing direction (the
//   closed STRIP renderer, offsetPolygon in getStripePolygons).
//
// Both agree when the left of travel is the outside of the ring, and are
// opposite otherwise. Given the points of the ring and the orientation valid
// in one state, returns the orientation that keeps the band on the same side
// in the other state (the mapping is its own inverse, so it serves both
// "close" and "open").
//
// Points may be in any space with x right / y down scaled by positive factors
// (pixels, normalized [0..1]): only the sign of the area matters.
//
// Pure: node-testable, relative imports only.

import { expandArcsInPath } from "../../geometry/utils/arcSampling.js";

const ARC_SAMPLES = 8;

// Same formula as offsetPolygon: > 0 means "left of the path" is the outside.
function getSignedArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    area += (p2.x - p1.x) * (p2.y + p1.y);
  }
  return area / 2;
}

export default function resolveClosedStripOrientation(points, orientation) {
  const sign = (orientation ?? 1) < 0 ? -1 : 1;
  if (!Array.isArray(points) || points.length < 3) return sign;

  const ring = expandArcsInPath(points, ARC_SAMPLES, true);
  const area = getSignedArea(ring);
  if (!Number.isFinite(area) || area === 0) return sign;

  return area > 0 ? sign : -sign;
}
