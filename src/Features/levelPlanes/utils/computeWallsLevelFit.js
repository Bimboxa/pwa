// « Caler les murs » — pure computation.
//
// For every vertex of a wall lying in a level plane (holes excluded, a
// vertex ON the outline counts as inside):
// - a SURFACE plane sets the FOOT of the wall there;
// - an UNDERSIDE plane sets its HEAD.
// A vertex only covered by a SURFACE plane keeps its local height (the wall
// stands on the surface, its head moves with its foot). A vertex outside
// every plane is left untouched.
//
// Several planes of a kind may cover a vertex (stacked levels on one base
// map): the foot goes to the SURFACE nearest to its current height, the head
// to the lowest UNDERSIDE above the (new) foot.
//
// Wall convention (extrudePolylineWall):
//   bottom_z_i = offsetZ + offsetBottom_i
//   top_z_i    = offsetZ + height + offsetTop_i
// Only the per-vertex offsets are returned: `offsetZ` / `height` may be forced
// by the template of the wall.
//
// Slopes: the planes are sampled at each vertex, so a wall follows a sloped
// plane exactly as long as the plane is flat between two of its vertices. A
// wall is reported in `approxWallIds` when it is not: a segment running over
// a change of slope / of plane, or a wall with vertices outside every plane
// (it needs a vertex at the crossing).
//
// Everything works in the pixel space of the base map (resolved annotations).
// Import-free (the plane sampler is injected) so it runs under node.

const EPS_M = 1e-6;
// Gap between a wall and its plane, mid-segment, reported as approximate.
const APPROX_TOLERANCE_M = 0.01;

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const isXY = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);

const round = (value) => Math.round(value * 1e5) / 1e5;

function pointInRing(point, ring) {
  let inside = false;
  for (let i = 0, n = ring.length, j = n - 1; i < n; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function distanceToRing(point, ring) {
  let best = Infinity;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t =
      len2 > 0
        ? Math.max(
            0,
            Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / len2)
          )
        : 0;
    const d = Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
    if (d < best) best = d;
  }
  return best;
}

/** Is `point` in the plane (outline included within `tolerancePx`)? */
export function isPointInLevelPlane(point, plane, tolerancePx = 0) {
  const outer = (plane?.outer ?? []).filter(isXY);
  if (!isXY(point) || outer.length < 3) return false;
  const holes = (plane.holes ?? [])
    .map((hole) => (hole ?? []).filter(isXY))
    .filter((hole) => hole.length >= 3);
  if (distanceToRing(point, outer) <= tolerancePx) return true;
  if (!pointInRing(point, outer)) return false;
  return !holes.some(
    (hole) =>
      pointInRing(point, hole) && distanceToRing(point, hole) > tolerancePx
  );
}

/**
 * @param {Object} args
 * @param {Array<{id, offsetZ, height, points: Array<{id, x, y, offsetTop,
 *   offsetBottom}>}>} args.walls - resolved walls (px)
 * @param {Array<{id, kind: "SURFACE"|"UNDERSIDE", outer: Array<{x, y}>,
 *   holes?: Array<Array<{x, y}>>}>} args.planes - resolved planes (px)
 * @param {(plane, point) => number|null} args.getPlaneZAt - height (m) of a
 *   plane under a point (px)
 * @param {number} [args.tolerancePx] - outline tolerance
 * @returns {{updates: Array<{wallId: string, offsetsByPointId: Object}>,
 *   fittedWallCount: number, fittedVertexCount: number,
 *   approxWallIds: string[]}}
 */
export default function computeWallsLevelFit({
  walls,
  planes,
  getPlaneZAt,
  tolerancePx = 0,
}) {
  const surfaces = (planes ?? []).filter((p) => p?.kind === "SURFACE");
  const undersides = (planes ?? []).filter((p) => p?.kind === "UNDERSIDE");

  const heightsAt = (candidates, point) =>
    candidates
      .filter((plane) => isPointInLevelPlane(point, plane, tolerancePx))
      .map((plane) => getPlaneZAt(plane, point))
      .filter((z) => Number.isFinite(z));

  const nearest = (zs, target) =>
    zs.reduce((best, z) =>
      Math.abs(z - target) < Math.abs(best - target) ? z : best
    );

  // Does the wall leave its planes between two fitted vertices? Checked at
  // the middle of the segment, against the plane nearest to the wall there.
  const isSegmentOffPlanes = (a, b) => {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const check = (candidates, za, zb) => {
      const zs = heightsAt(candidates, mid);
      if (zs.length === 0) return false;
      const expected = (za + zb) / 2;
      return Math.abs(nearest(zs, expected) - expected) > APPROX_TOLERANCE_M;
    };
    return (
      (a.onSurface && b.onSurface && check(surfaces, a.bottom, b.bottom)) ||
      (a.onUnderside && b.onUnderside && check(undersides, a.top, b.top))
    );
  };

  const updates = [];
  const approxWallIds = [];
  let fittedVertexCount = 0;

  for (const wall of walls ?? []) {
    const offsetZ = num(wall?.offsetZ);
    const height = num(wall?.height);
    const offsetsByPointId = {};
    let changed = false;
    let touched = 0;
    let approx = false;
    let previous = null;
    let vertexCount = 0;

    for (const point of wall?.points ?? []) {
      if (!point?.id || !isXY(point)) continue;
      vertexCount += 1;
      const bottom = offsetZ + num(point.offsetBottom);
      const top = offsetZ + height + num(point.offsetTop);

      const surfaceZs = heightsAt(surfaces, point);
      let nextBottom = bottom;
      if (surfaceZs.length > 0) {
        nextBottom = nearest(surfaceZs, bottom);
      }

      const undersideZs = heightsAt(undersides, point).filter(
        (z) => z > nextBottom + EPS_M
      );
      let nextTop = top;
      if (undersideZs.length > 0) {
        nextTop = Math.min(...undersideZs);
      } else if (surfaceZs.length > 0) {
        // standing on the surface: the local height is kept
        nextTop = top + (nextBottom - bottom);
      }

      if (surfaceZs.length === 0 && undersideZs.length === 0) {
        previous = null;
        continue;
      }
      touched += 1;
      const fitted = {
        x: point.x,
        y: point.y,
        bottom: nextBottom,
        top: nextTop,
        onSurface: surfaceZs.length > 0,
        onUnderside: undersideZs.length > 0,
      };
      if (previous && isSegmentOffPlanes(previous, fitted)) approx = true;
      previous = fitted;

      const offsetBottom = round(nextBottom - offsetZ);
      const offsetTop = round(nextTop - offsetZ - height);
      offsetsByPointId[point.id] = { offsetBottom, offsetTop };
      if (
        Math.abs(offsetBottom - num(point.offsetBottom)) > EPS_M ||
        Math.abs(offsetTop - num(point.offsetTop)) > EPS_M
      ) {
        changed = true;
      }
    }

    if (changed) {
      updates.push({ wallId: wall.id, offsetsByPointId });
      fittedVertexCount += touched;
    }
    if (touched > 0 && (approx || touched < vertexCount)) {
      approxWallIds.push(wall.id);
    }
  }

  return {
    updates,
    fittedWallCount: updates.length,
    fittedVertexCount,
    approxWallIds,
  };
}
