// Band (STRIP) of the « Pinceau » in edge mode (mapEditor
// .meshBrushEdgeAnnotationType "STRIP"): geometry helpers shared by the hover
// preview (useMeshBrushPointerHandlers) and the commit
// (commitMeshBrush2dService).
//
// Edges come in the base-map-LOCAL frame of the brush (meters, x right, y UP,
// z above the plane — meshPaintFrame). The band follows the model of the
// stored STRIP (buildStripPreviewRails / commitDrawnPolylineService): the
// edge is one EDGE of the band, the other one is its parallel offset in the
// plan of the base map — left of travel for a positive distance, in IMAGE
// space (y down) — and each offset point keeps the altitude of its station.
//
// Pure: node-testable, relative imports only.

import buildStripPreviewRails from "../../threedDrawing/utils/buildStripPreviewRails.js";

const CLOSE_TOL_M = 1e-4;

const isClosedPath = (points) => {
  if (!(points?.length > 3)) return false;
  const a = points[0];
  const b = points[points.length - 1];
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < CLOSE_TOL_M;
};

/**
 * The two rails of the band along an edge.
 *
 * @param {object} params
 * @param {{x: number, y: number, z: number}[]} params.points - the edge
 *   (local meters)
 * @param {number} params.meterByPx - scale of the base map
 * @param {number} params.distancePx - signed band width in image pixels
 *   (getStripDistancePx: width × stripOrientation)
 * @returns {{railA: {x, y, z}[], railB: {x, y, z}[]} | null} station-
 *   correspondent rails in local meters (railA: the edge), null when there is
 *   no band (vertical edge, no width, no scale).
 */
export function buildBrushStripRails({ points, meterByPx, distancePx }) {
  if (!(meterByPx > 0)) return null;
  // Local meters → image-oriented pixels (the origin does not matter for an
  // offset; y flips).
  const rails = buildStripPreviewRails({
    points: (points ?? []).map((p) => ({
      x: p.x / meterByPx,
      y: -p.y / meterByPx,
      offset: p.z,
    })),
    distancePx,
  });
  if (!rails) return null;
  const toLocal = (p) => ({
    x: p.x * meterByPx,
    y: -p.y * meterByPx,
    z: p.offset,
  });
  return { railA: rails.railA.map(toLocal), railB: rails.railB.map(toLocal) };
}

// Twice the signed plan area of a closed path.
function signedArea2(points) {
  let area = 0;
  for (let i = 0; i < points.length - 1; i++) {
    area += points[i].x * points[i + 1].y - points[i + 1].x * points[i].y;
  }
  return area;
}

/**
 * `points` in the travel direction of `reference`. The side of a band is
 * relative to the travel direction of its edge: the edge re-detected at the
 * commit (un-shrunk host) must run like the hovered one, or the band would
 * land on the other side than previewed.
 *
 * - open edges: same direction as the reference chord (first → last);
 * - closed edges: same winding in the plan.
 *
 * @returns {{x, y, z}[]} `points`, or a reversed copy.
 */
export function alignEdgeDirection(points, reference) {
  if (!(points?.length >= 2) || !(reference?.length >= 2)) return points;
  let isOpposite;
  if (isClosedPath(points) && isClosedPath(reference)) {
    isOpposite = signedArea2(points) * signedArea2(reference) < 0;
  } else {
    const a = points[0];
    const b = points[points.length - 1];
    const ra = reference[0];
    const rb = reference[reference.length - 1];
    isOpposite =
      (b.x - a.x) * (rb.x - ra.x) +
        (b.y - a.y) * (rb.y - ra.y) +
        (b.z - a.z) * (rb.z - ra.z) <
      0;
  }
  return isOpposite ? [...points].reverse() : points;
}
