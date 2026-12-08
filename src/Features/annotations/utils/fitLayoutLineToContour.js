// Layout lines ("lignes de calepinage") of a POLYGON: both ends of the line
// are connected to the polygon OUTER contour. Each end slides along its own
// segment direction — extended or shortened — to the nearest crossing with
// the outer ring (the cuts / inner loops are ignored).
//
// Everything in ONE coordinate space (pixels of the resolved annotation).
// Relative imports only: this file runs under `node --test`.

import {
  getLayoutLineRingsPx,
  lineRingIntersections,
} from "./computeLayoutLineBars.js";

function isFinitePoint(p) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y);
}

// New position of the end `end`, sliding along the direction neighbour → end.
// Returns null when the end must stay where it is (degenerate segment, no
// crossing ahead of the neighbour, already on the contour).
function fitEnd(end, neighbour, outerRing, eps) {
  const dx = end.x - neighbour.x;
  const dy = end.y - neighbour.y;
  const length = Math.hypot(dx, dy);
  if (!(length > eps)) return null;
  const dir = { x: dx / length, y: dy / length };
  const us = [];
  lineRingIntersections(neighbour, dir, outerRing, us, eps);
  // Crossings strictly ahead of the neighbour only: the end never folds
  // back over the rest of the line.
  let best = null;
  for (const u of us) {
    if (!(u > eps)) continue;
    if (best === null || Math.abs(u - length) < Math.abs(best - length))
      best = u;
  }
  if (best === null || Math.abs(best - length) <= eps) return null;
  return { x: neighbour.x + dir.x * best, y: neighbour.y + dir.y * best };
}

// `points`: the line points in px ([{x, y, ...}], extra keys preserved).
// Returns a new array where the first / last points sit on `outerRing`.
export default function fitLayoutLineToContour({ points, outerRing }) {
  if (!Array.isArray(points) || points.length < 2) return points;
  if (!Array.isArray(outerRing) || outerRing.length < 3) return points;
  if (!points.every(isFinitePoint)) return points;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of outerRing) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const eps = Math.max(1e-7, Math.hypot(maxX - minX, maxY - minY) * 1e-6);

  const n = points.length;
  const first = fitEnd(points[0], points[1], outerRing, eps);
  const last = fitEnd(points[n - 1], points[n - 2], outerRing, eps);
  if (!first && !last) return points;
  // A 2-point line fully outside the polygon could cross its own ends.
  if (n === 2 && first && last) {
    const before =
      (points[1].x - points[0].x) * (last.x - first.x) +
      (points[1].y - points[0].y) * (last.y - first.y);
    if (!(before > 0)) return points;
  }
  return points.map((p, i) => {
    if (i === 0 && first) return { ...p, ...first };
    if (i === n - 1 && last) return { ...p, ...last };
    return p;
  });
}

// Same, against a RESOLVED (px) polygon annotation.
export function fitLayoutLineToAnnotation(points, annotation) {
  if (annotation?.type !== "POLYGON") return points;
  const { outerRing } = getLayoutLineRingsPx(annotation);
  return fitLayoutLineToContour({ points, outerRing });
}

// Vertex drag of a layout-line point: position to commit for `pointId` moved
// to `newPos`. A moved END lands on the outer contour; any other point is
// returned as is (an end already on the contour stays on it).
export function fitLayoutLinePointMove({ annotations, pointId, newPos }) {
  for (const ann of annotations ?? []) {
    if (ann?.type !== "POLYGON" || !Array.isArray(ann.layoutLines)) continue;
    for (const line of ann.layoutLines) {
      const pts = line?.points ?? [];
      const idx = pts.findIndex((g) => (g?.pointId ?? g?.id) === pointId);
      if (idx === -1) continue;
      if (idx !== 0 && idx !== pts.length - 1) return newPos;
      const moved = pts.map((g, i) =>
        i === idx ? { ...g, x: newPos.x, y: newPos.y } : g
      );
      const fitted = fitLayoutLineToAnnotation(moved, ann);
      return { ...newPos, x: fitted[idx].x, y: fitted[idx].y };
    }
  }
  return newPos;
}
