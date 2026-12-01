const EPSILON = 1e-6;

/**
 * Detects a line closed by repeating its first point at the end
 * ([A, B, C, D, A]): same id, or same coordinates.
 *
 * @param {Array<{id, x, y}>} points - resolved points
 * @returns {{isClosed: boolean, points: Array}} points without the duplicated
 *   closing point when closed, the input array otherwise
 */
export default function getClosedByRepeatedPoint(points) {
  if (!Array.isArray(points) || points.length <= 3) {
    return { isClosed: false, points };
  }

  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return { isClosed: false, points };

  const sameId = first.id != null && first.id === last.id;
  const sameCoords =
    Number.isFinite(first.x) &&
    Number.isFinite(first.y) &&
    Number.isFinite(last.x) &&
    Number.isFinite(last.y) &&
    Math.abs(first.x - last.x) < EPSILON &&
    Math.abs(first.y - last.y) < EPSILON;

  if (!sameId && !sameCoords) return { isClosed: false, points };

  return { isClosed: true, points: points.slice(0, -1) };
}
