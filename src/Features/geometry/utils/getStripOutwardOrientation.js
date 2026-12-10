// "Orienter vers l'extérieur" of a STRIP (annotation `band.outward`): the
// stripOrientation sign (+1 / -1) that puts the band on the side AWAY from the
// surface it runs along.
//
// - closed strip: +1 (a positive offset is outside the contour, see
//   offsetPolygon);
// - open strip: each segment probes both of its sides, just off its midpoint,
//   against the surfaces; the side lying on a surface loses. +1 is the left of
//   the drawing direction (offsetPolylineAsPolygon).
//
// Returns null when no surface settles it (none nearby, or both sides equally
// covered): the caller keeps the stored stripOrientation.
//
//   strip    — { points: [{x,y}], closeLine }
//   surfaces — [[{x,y}, …], …] outer loops, in the same space as the points
//
// Pure.

// Probe distance off the segment, as a fraction of its length.
const PROBE_RATIO = 0.02;

function pointInLoop(x, y, loop) {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const pi = loop[i];
    const pj = loop[j];
    if (
      pi.y > y !== pj.y > y &&
      x < ((pj.x - pi.x) * (y - pi.y)) / (pj.y - pi.y) + pi.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

export default function getStripOutwardOrientation(strip, surfaces) {
  const points = strip?.points ?? [];
  if (points.length < 2) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const isClosed =
    Boolean(strip.closeLine) ||
    (points.length >= 4 && first.x === last.x && first.y === last.y);
  if (isClosed && points.length >= 3) return 1;

  const loops = (surfaces ?? []).filter((loop) => loop?.length >= 3);
  if (!loops.length) return null;

  let leftScore = 0;
  let rightScore = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (!(len > 0)) continue;
    const eps = len * PROBE_RATIO;
    const nx = (-dy / len) * eps;
    const ny = (dx / len) * eps;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (loops.some((loop) => pointInLoop(mx + nx, my + ny, loop)))
      leftScore += len;
    if (loops.some((loop) => pointInLoop(mx - nx, my - ny, loop)))
      rightScore += len;
  }

  if (leftScore === rightScore) return null;
  // Surface on the left → band on the right, and conversely.
  return leftScore > rightScore ? -1 : 1;
}
