// Tolerance in NORMALIZED [0..1] coords (db.points space). For pixel-space
// rings, scale it by the image size (epsX = EPS * width, epsY = EPS * height).
export const COINCIDENT_POINTS_EPS = 1e-6;

const isCircle = (p) => p?.type === "circle";

function areCoincident(a, b, epsX, epsY) {
  if (!a || !b) return false;
  if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) return false;
  if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) return false;
  if (Math.abs(a.x - b.x) > epsX || Math.abs(a.y - b.y) > epsY) return false;
  // Same x / y at different heights is a legit vertical segment in 3D.
  if ((a.offsetBottom ?? 0) !== (b.offsetBottom ?? 0)) return false;
  if ((a.offsetTop ?? 0) !== (b.offsetTop ?? 0)) return false;
  return true;
}

/**
 * Indices of the ring points to DROP so that no two consecutive points of the
 * ring are coincident (same x / y and same height offsets). A ring must never
 * hold such a pair: it breaks the square → circle → square arc pattern and
 * stacks two handles on screen.
 *
 * Of a coincident pair, the "circle" (arc midpoint) is dropped and the
 * "square" vertex kept; with equal types the later point is dropped.
 * Returns [] when the cleaned ring would be degenerate (< 2 points, or < 3
 * for a closed ring).
 */
export default function getCoincidentConsecutivePointIndices(
  points,
  { closed = false, epsX = COINCIDENT_POINTS_EPS, epsY = epsX } = {}
) {
  if (!Array.isArray(points) || points.length < 2) return [];

  const kept = []; // indices
  const dropped = [];
  points.forEach((p, i) => {
    const lastIdx = kept[kept.length - 1];
    if (lastIdx === undefined || !areCoincident(points[lastIdx], p, epsX, epsY)) {
      kept.push(i);
      return;
    }
    if (isCircle(points[lastIdx]) && !isCircle(p)) {
      dropped.push(lastIdx);
      kept[kept.length - 1] = i;
    } else {
      dropped.push(i);
    }
  });

  // closing segment (last → first)
  if (closed && kept.length > 1) {
    const firstIdx = kept[0];
    const lastIdx = kept[kept.length - 1];
    if (areCoincident(points[lastIdx], points[firstIdx], epsX, epsY)) {
      if (isCircle(points[firstIdx]) && !isCircle(points[lastIdx])) {
        dropped.push(firstIdx);
        kept.shift();
      } else {
        dropped.push(lastIdx);
        kept.pop();
      }
    }
  }

  if (dropped.length === 0) return [];
  if (kept.length < (closed ? 3 : 2)) return [];
  return dropped.sort((a, b) => a - b);
}
