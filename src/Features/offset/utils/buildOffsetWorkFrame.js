// Work frame of the « Offset » command in the 3D editor: the 2D frame the
// offset of a picked edge is computed in (buildOffsetPlan is frame-agnostic)
// and the way back to the base-map-LOCAL frame (meters, the frame of
// imagesManager.getGroup(baseMapId)).
//
// Two kinds of frames:
// - PLAN: the edge is a line of a 2D-encoded annotation (the contour / an
//   opening of a surface, a polyline) — the frame is the pixel frame of the
//   resolved annotation, lifted at the height of the picked edge. The commit
//   is the 2D one (commitOffsetService);
// - FACE: any other edge (3D mesh, wall, prism, imported object) — the frame
//   is the plane of the flat face the edge borders (the one the user looks
//   at), in meters; the face (contour + holes) stands for the surface.
//
// Pure: node-testable, relative imports only.

import findEdgeLoop from "../../meshPaint/utils/findEdgeLoop.js";

import getOffsetPieces, { pickOffsetPiece } from "./getOffsetPieces.js";
import { isOffsetHost } from "./isOffsetHost.js";

// Plan distance (m) under which a 3D edge IS a line of its annotation.
const PLAN_MATCH_TOL_M = 1e-2;
// Shorter in plan than this, an edge is vertical: no plan line.
const MIN_PLAN_LENGTH_M = 1e-3;
const FACE_MATCH_TOL_M = 2e-3;

export const OFFSET_FRAME_KINDS = { PLAN: "PLAN", FACE: "FACE" };

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const length = (a) => Math.hypot(a.x, a.y, a.z);
const normalize = (a) => {
  const l = length(a);
  return l > 0 ? { x: a.x / l, y: a.y / l, z: a.z / l } : null;
};
const midpoint = (a, b) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
  z: (a.z + b.z) / 2,
});

// Pixel frame of a base map lifted at local height z.
export function buildPlanFrame({ annotation, piece, metrics, z }) {
  const { imageWidth, imageHeight, meterByPx } = metrics;
  return {
    kind: OFFSET_FRAME_KINDS.PLAN,
    annotation,
    piece,
    // meters per frame unit
    unit: meterByPx,
    imageSize: { width: imageWidth, height: imageHeight },
    plane: { point: { x: 0, y: 0, z }, normal: { x: 0, y: 0, z: 1 } },
    toLocal: (p) => ({
      x: (p.x - imageWidth / 2) * meterByPx,
      y: -(p.y - imageHeight / 2) * meterByPx,
      z,
    }),
    to2d: (p) => ({
      x: p.x / meterByPx + imageWidth / 2,
      y: -p.y / meterByPx + imageHeight / 2,
    }),
  };
}

/**
 * @param {object} params
 * @param {Array<{x, y, z}>} params.points - the picked edge (local)
 * @param {object|null} params.source - resolved annotation of the host
 * @param {{imageWidth, imageHeight, meterByPx}|null} params.metrics
 * @param {object} params.index - host part index (buildHostPartIndex)
 * @param {{x, y, z}|null} [params.hitNormal] - local normal of the face
 *   under the cursor
 * @returns {object|null} the frame ({kind, annotation, piece, unit, plane,
 *   toLocal, to2d, imageSize?}), null when the edge has no frame (it borders
 *   no flat face)
 */
export default function buildOffsetWorkFrame({
  points,
  source,
  metrics,
  index,
  hitNormal = null,
}) {
  if (!points || points.length < 2) return null;
  const [a, b] = points;
  const mid = midpoint(a, b);

  // a line of the annotation itself
  if (metrics && isOffsetHost(source)) {
    const planLength = Math.hypot(b.x - a.x, b.y - a.y);
    if (planLength > MIN_PLAN_LENGTH_M) {
      const frame = buildPlanFrame({
        annotation: source,
        piece: null,
        metrics,
        z: mid.z,
      });
      const hit = pickOffsetPiece(
        getOffsetPieces(source),
        frame.to2d(mid),
        PLAN_MATCH_TOL_M / metrics.meterByPx
      );
      if (hit) return { ...frame, piece: hit.piece };
    }
  }

  // the flat face the edge borders
  const found = findEdgeLoop(index, points, {
    preferNormal: (hitNormal && normalize(hitNormal)) ?? { x: 0, y: 0, z: 1 },
  });
  if (!found) return null;
  const normal = normalize(found.normal);
  const contour = found.polygon.contour;
  const origin = contour[0];
  let u = null;
  for (let i = 1; i < contour.length && !u; i++) {
    u = normalize(sub(contour[i], origin));
  }
  if (!normal || !u) return null;
  const v = cross(normal, u);
  const to2d = (p) => {
    const d = sub(p, origin);
    return { x: dot(d, u), y: dot(d, v) };
  };
  const toLocal = (p) => ({
    x: origin.x + u.x * p.x + v.x * p.y,
    y: origin.y + u.y * p.x + v.y * p.y,
    z: origin.z + u.z * p.x + v.z * p.y,
  });
  const annotation = {
    type: "POLYGON",
    points: contour.map(to2d),
    cuts: (found.polygon.holes || []).map((hole) => ({
      points: hole.map(to2d),
    })),
  };
  const hit = pickOffsetPiece(
    getOffsetPieces(annotation),
    to2d(mid),
    FACE_MATCH_TOL_M
  );
  if (!hit) return null;
  return {
    kind: OFFSET_FRAME_KINDS.FACE,
    annotation,
    piece: hit.piece,
    unit: 1,
    plane: { point: origin, normal },
    toLocal,
    to2d,
  };
}
