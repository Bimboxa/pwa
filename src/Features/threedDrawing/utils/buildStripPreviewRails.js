// The two edges of a band (STRIP) being drawn in the 3D editor, for its live
// preview (DrawingOverlayThreed).
//
// Same model as the committed band (commitDrawnPolylineService +
// buildSlopedStripMesh): the drawn vertices are one EDGE of the band, the
// other edge is its parallel offset IN THE PLAN of the host base map — left
// of travel for a positive distance (offsetPolyline) — and each offset point
// takes the altitude of its station, so the band is horizontal across its
// width and tilts only along the path.
//
// points: the path (placed vertices, then the cursor) projected on the host
//   base map — { x, y } in image pixels, `offset` in metres above its plane.
// distancePx: signed band width in image pixels (getStripDistancePx: width ×
//   stripOrientation).
//
// Returns { railA, railB } — station-correspondent arrays of { x, y, offset }
// — or null when there is no band to show (fewer than two distinct plan
// positions, no width, degenerate offset). Consecutive vertices at the same
// plan position (a vertical segment) are merged: it has no band.
//
// Pure: node-testable, relative imports only.

import { offsetPolyline } from "../../geometry/utils/offsetPolylineAsPolygon.js";

// Same threshold as buildSlopedStripMesh: the offset skips zero-length
// segments, which would break the station ↔ station correspondence.
const DEDUP_EPS_PX = 0.1;

export default function buildStripPreviewRails({ points, distancePx }) {
  if (!Number.isFinite(distancePx) || distancePx === 0) return null;

  const railA = [];
  for (const p of points ?? []) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
    const last = railA[railA.length - 1];
    if (
      last &&
      Math.abs(p.x - last.x) <= DEDUP_EPS_PX &&
      Math.abs(p.y - last.y) <= DEDUP_EPS_PX
    ) {
      continue;
    }
    railA.push({ x: p.x, y: p.y, offset: p.offset ?? 0 });
  }
  if (railA.length < 2) return null;

  const offsetPoints = offsetPolyline(railA, distancePx);
  if (!offsetPoints || offsetPoints.length !== railA.length) return null;
  if (offsetPoints.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y)))
    return null;

  return {
    railA,
    railB: offsetPoints.map((p, i) => ({
      x: p.x,
      y: p.y,
      offset: railA[i].offset,
    })),
  };
}
