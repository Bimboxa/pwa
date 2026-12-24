import {
  ITEM_RADIUS,
  ITEM_RADIUS_PER_EXTRA_CHAR,
} from "../constants/nomenclatureConstants";

// Pure geometry of a nomenclature item (node-testable). Every length is in
// the unit of the points handed in (image px in the editors).

// Radius of the disc (page pt) for the number it shows.
export function getItemRadius(number) {
  const extra = Math.max(0, String(number ?? "").length - 2);
  return ITEM_RADIUS + extra * ITEM_RADIUS_PER_EXTRA_CHAR;
}

// Leader from the disc to the pointed spot, with one break point: a
// horizontal part leaves the disc on the side of the target, then the line
// runs straight to the target.
//
//   → { points, direction }
//
// `points`: disc edge → [break point] → target. The horizontal part never
// goes past the target: it shortens, down to a single straight segment when
// the target sits above / below the disc. `direction`: unit vector of the
// last segment (orientation of the arrow head), null when the target is
// inside the disc (nothing to draw).
export function getNomenclatureLeaderGeometry({
  target,
  center,
  radius,
  stub,
}) {
  const dx = target.x - center.x;
  const dy = target.y - center.y;
  const distance = Math.hypot(dx, dy);
  if (!(distance > radius)) return { points: [], direction: null };

  const side = dx >= 0 ? 1 : -1;
  const stubLength = Math.min(stub, Math.max(0, Math.abs(dx) - radius));
  // no room for a horizontal part, or the target is on the horizontal of
  // the disc: one straight segment from the disc edge
  if (stubLength < stub * 0.1 || Math.abs(dy) < 1e-6) {
    const ux = dx / distance;
    const uy = dy / distance;
    return {
      points: [
        { x: center.x + ux * radius, y: center.y + uy * radius },
        { x: target.x, y: target.y },
      ],
      direction: { x: ux, y: uy },
    };
  }

  const start = { x: center.x + side * radius, y: center.y };
  const elbow = { x: center.x + side * (radius + stubLength), y: center.y };
  const ex = target.x - elbow.x;
  const ey = target.y - elbow.y;
  const length = Math.hypot(ex, ey) || 1;
  return {
    points: [start, elbow, { x: target.x, y: target.y }],
    direction: { x: ex / length, y: ey / length },
  };
}

// Triangle of the arrow head: tip on the target, pointing along `direction`.
export function getArrowHeadPoints({ target, direction, length, halfWidth }) {
  const base = {
    x: target.x - direction.x * length,
    y: target.y - direction.y * length,
  };
  const nx = -direction.y;
  const ny = direction.x;
  return [
    { x: target.x, y: target.y },
    { x: base.x + nx * halfWidth, y: base.y + ny * halfWidth },
    { x: base.x - nx * halfWidth, y: base.y - ny * halfWidth },
  ];
}

// Axis snap of a disc centre on the centres of the other discs: each axis
// independently takes the nearest candidate within `tolerance`.
//
//   → { x, y, snapX, snapY }   snapX / snapY: the candidate point the
//                              vertical / horizontal alignment comes from
export function getNomenclatureAxisSnap(point, candidates, tolerance) {
  let snapX = null;
  let snapY = null;
  let bestDx = tolerance;
  let bestDy = tolerance;
  for (const candidate of candidates ?? []) {
    if (!candidate) continue;
    const dx = Math.abs(candidate.x - point.x);
    const dy = Math.abs(candidate.y - point.y);
    if (dx <= bestDx) {
      bestDx = dx;
      snapX = candidate;
    }
    if (dy <= bestDy) {
      bestDy = dy;
      snapY = candidate;
    }
  }
  return {
    x: snapX ? snapX.x : point.x,
    y: snapY ? snapY.y : point.y,
    snapX,
    snapY,
  };
}
