// « Caler les murs » — pure computation.
//
// Along a wall, under / over the level planes it runs through (holes
// excluded, the outline counts as inside):
// - a SURFACE plane sets the FOOT of the wall;
// - an UNDERSIDE plane sets its HEAD.
// A part only covered by a SURFACE plane keeps its local height (the wall
// stands on the surface, its head moves with its foot). A part outside every
// plane is left untouched — without a surface under it, the foot never moves.
//
// Several planes of a kind may cover a place (stacked levels on one base
// map): the foot goes to the SURFACE nearest to its current height, the head
// to the lowest UNDERSIDE above the (new) foot.
//
// Each vertex is fitted on its two SIDES (the planes the wall runs through
// just before it, and just after it), each at the height of those planes AT
// the vertex. The two sides agree on a slope break, a ridge, the inside of a
// plane. They differ on a STEP: the wall passes from a plane to another one
// (or leaves its plane) at another height. A wall cannot hold two heights at
// one vertex: it is CUT there — `pieces` — and each piece gets its side.
//
// The walls are expected with a vertex wherever the planes change along them
// (computeWallSlopeBreaks adds them, flagged `_inserted`): the added vertices
// the fitted wall runs straight through are dropped again here.
//
// Wall conventions — the 3D builders have two:
//   bottom_z_i = offsetZ + offsetBottom_i
//   thin wall (px line, extrudePolylineWall): the head is fixed,
//     top_z_i = offsetZ + height + offsetTop_i
//   thick wall (strip / cm line: extruded footprint, extrudeClosedShape):
//     the head rides on the foot — `wall.topFollowsFoot`,
//     top_z_i = offsetZ + offsetBottom_i + height + offsetTop_i
// Only the per-vertex offsets are returned: `offsetZ` / `height` may be forced
// by the template of the wall.
//
// A wall is reported in `approxWallIds` when a segment still leaves its
// planes between two fitted vertices (an arc, a missing vertex).
//
// Everything works in the pixel space of the base map (resolved annotations).
// Import-free (the plane sampler is injected) so it runs under node.

const EPS_M = 1e-6;
// Two sides of a vertex further apart than this are a step: the wall is cut.
const STEP_EPS_M = 1e-4;
// Added vertex kept only when the fitted wall bends there by more than this.
const FLAT_EPS_M = 1e-3;
// A side of a vertex is read this far along the wall (px), at least.
const MIN_PROBE_PX = 0.5;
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
 * @param {Array<{id, offsetZ, height, closeLine?, topFollowsFoot?, points: Array<{id, x, y,
 *   offsetTop, offsetBottom, _inserted?}>}>} args.walls - resolved walls (px)
 * @param {Array<{id, kind: "SURFACE"|"UNDERSIDE", outer: Array<{x, y}>,
 *   holes?: Array<Array<{x, y}>>}>} args.planes - resolved planes (px)
 * @param {(plane, point) => number|null} args.getPlaneZAt - height (m) of a
 *   plane under a point (px)
 * @param {number} [args.tolerancePx] - outline tolerance
 * @returns {{updates: Array<{wallId: string, closed: boolean, pieces:
 *   Array<Array<{id, inserted: boolean, x, y, offsetBottom, offsetTop}>>,
 *   offsetsByPointId: Object}>, fittedWallCount: number, fittedVertexCount:
 *   number, splitCount: number, approxWallIds: string[]}} per wall to write:
 *   its pieces in order (one when it is not cut; `closed`: it stays a closed
 *   ring), each a list of vertices with their offsets — the last vertex of a
 *   piece and the first of the next one are the same point, at two heights.
 *   `offsetsByPointId`: the same offsets by point id (side before the vertex
 *   on a step).
 */
export default function computeWallsLevelFit({
  walls,
  planes,
  getPlaneZAt,
  tolerancePx = 0,
}) {
  const surfaces = (planes ?? []).filter((p) => p?.kind === "SURFACE");
  const undersides = (planes ?? []).filter((p) => p?.kind === "UNDERSIDE");
  const probePx = Math.max(4 * tolerancePx, MIN_PROBE_PX);

  // heights at `point` of the planes found at `probe`
  const heightsAt = (candidates, probe, point) =>
    candidates
      .filter((plane) => isPointInLevelPlane(probe, plane, tolerancePx))
      .map((plane) => getPlaneZAt(plane, point))
      .filter((z) => Number.isFinite(z));

  const nearest = (zs, target) =>
    zs.reduce((best, z) =>
      Math.abs(z - target) < Math.abs(best - target) ? z : best
    );

  // a little way from `point` towards `toward` (the middle of a short segment)
  const probeToward = (point, toward) => {
    if (!toward) return point;
    const dx = toward.x - point.x;
    const dy = toward.y - point.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) return point;
    const step = Math.min(length / 2, probePx);
    return {
      x: point.x + (dx / length) * step,
      y: point.y + (dy / length) * step,
    };
  };

  // Fit of one side of a vertex: the planes read at `probe`.
  const fitSide = (point, probe, bottom, top) => {
    const surfaceZs = heightsAt(surfaces, probe, point);
    let nextBottom = bottom;
    if (surfaceZs.length > 0) nextBottom = nearest(surfaceZs, bottom);

    const undersideZs = heightsAt(undersides, probe, point).filter(
      (z) => z > nextBottom + EPS_M
    );
    let nextTop = top;
    if (undersideZs.length > 0) {
      nextTop = Math.min(...undersideZs);
    } else if (surfaceZs.length > 0) {
      // standing on the surface: the local height is kept
      nextTop = top + (nextBottom - bottom);
    }
    return {
      bottom: nextBottom,
      top: nextTop,
      onSurface: surfaceZs.length > 0,
      onUnderside: undersideZs.length > 0,
    };
  };

  // Does the wall leave its planes between two fitted vertices? Checked at
  // the middle of the segment, against the plane nearest to the wall there.
  const isSegmentOffPlanes = (a, b) => {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const check = (candidates, za, zb) => {
      const zs = heightsAt(candidates, mid, mid);
      if (zs.length === 0) return false;
      const expected = (za + zb) / 2;
      return Math.abs(nearest(zs, expected) - expected) > APPROX_TOLERANCE_M;
    };
    return (
      (a.out.onSurface &&
        b.in.onSurface &&
        check(surfaces, a.out.bottom, b.in.bottom)) ||
      (a.out.onUnderside &&
        b.in.onUnderside &&
        check(undersides, a.out.top, b.in.top))
    );
  };

  const updates = [];
  const approxWallIds = [];
  let fittedVertexCount = 0;
  let splitCount = 0;

  for (const wall of walls ?? []) {
    const offsetZ = num(wall?.offsetZ);
    const height = num(wall?.height);
    const points = (wall?.points ?? []).filter((p) => p?.id && isXY(p));
    const count = points.length;
    if (count === 0) continue;
    const closed = Boolean(wall?.closeLine) && count >= 3;
    // thick wall: its head rides on its foot (see the conventions above)
    const follows = Boolean(wall?.topFollowsFoot);
    const toOffsets = (side) => {
      const offsetBottom = round(side.bottom - offsetZ);
      return {
        offsetBottom,
        offsetTop: round(
          side.top - offsetZ - height - (follows ? offsetBottom : 0)
        ),
      };
    };

    // --- the two sides of every vertex
    let vertices = points.map((point, i) => {
      const before = points[i - 1] ?? (closed ? points[count - 1] : null);
      const after = points[i + 1] ?? (closed ? points[0] : null);
      const bottom = offsetZ + num(point.offsetBottom);
      const top =
        offsetZ +
        height +
        num(point.offsetTop) +
        (follows ? num(point.offsetBottom) : 0);
      const sideIn =
        before || !after
          ? fitSide(point, probeToward(point, before), bottom, top)
          : null;
      const sideOut = after
        ? fitSide(point, probeToward(point, after), bottom, top)
        : null;
      const inSide = sideIn ?? sideOut;
      const outSide = sideOut ?? sideIn;
      return {
        id: point.id,
        inserted: Boolean(point._inserted),
        x: point.x,
        y: point.y,
        in: { ...inSide, ...toOffsets(inSide) },
        out: { ...outSide, ...toOffsets(outSide) },
        own: {
          offsetBottom: num(point.offsetBottom),
          offsetTop: num(point.offsetTop),
        },
        isStep:
          Math.abs(inSide.bottom - outSide.bottom) > STEP_EPS_M ||
          Math.abs(inSide.top - outSide.top) > STEP_EPS_M,
      };
    });

    // --- added vertices the fitted wall runs straight through: dropped
    let again = true;
    while (again) {
      again = false;
      for (let i = 0; i < vertices.length; i++) {
        const vertex = vertices[i];
        if (!vertex.inserted || vertex.isStep) continue;
        const n = vertices.length;
        const before = vertices[i - 1] ?? (closed ? vertices[n - 1] : null);
        const after = vertices[i + 1] ?? (closed ? vertices[0] : null);
        if (!before || !after || before === vertex || after === vertex) {
          continue;
        }
        const d0 = Math.hypot(vertex.x - before.x, vertex.y - before.y);
        const d1 = Math.hypot(after.x - vertex.x, after.y - vertex.y);
        if (d0 + d1 < 1e-9) continue;
        const t = d0 / (d0 + d1);
        const flat = ["offsetBottom", "offsetTop"].every(
          (key) =>
            Math.abs(
              vertex.in[key] -
                (before.out[key] + t * (after.in[key] - before.out[key]))
            ) <= FLAT_EPS_M
        );
        if (flat) {
          vertices = vertices.filter((v) => v !== vertex);
          again = true;
          break;
        }
      }
    }

    // --- approximate segments
    const segmentCount = closed ? vertices.length : vertices.length - 1;
    let approx = false;
    for (let i = 0; i < segmentCount && !approx; i++) {
      approx = isSegmentOffPlanes(
        vertices[i],
        vertices[(i + 1) % vertices.length]
      );
    }
    if (approx) approxWallIds.push(wall.id);

    // --- pieces: the wall is cut on its steps (never on the two ends of an
    // open wall: one side only there)
    const last = vertices.length - 1;
    const stepIdx = vertices
      .map((vertex, i) => (vertex.isStep ? i : -1))
      .filter((i) => i >= 0 && (closed || (i > 0 && i < last)));
    const asPoint = (vertex, side) => ({
      id: vertex.id,
      inserted: vertex.inserted,
      x: vertex.x,
      y: vertex.y,
      offsetBottom: vertex[side].offsetBottom,
      offsetTop: vertex[side].offsetTop,
    });
    const pieces = [];
    if (stepIdx.length === 0) {
      pieces.push(vertices.map((vertex) => asPoint(vertex, "in")));
    } else {
      // a closed ring starts on its first step and comes back to it
      const order = closed
        ? Array.from(
            { length: vertices.length + 1 },
            (_, k) => (stepIdx[0] + k) % vertices.length
          )
        : vertices.map((_, i) => i);
      const cuts = new Set(stepIdx);
      let piece = [];
      order.forEach((index, k) => {
        const vertex = vertices[index];
        const isEnd = k === order.length - 1;
        if (k > 0 && (cuts.has(index) || isEnd)) {
          piece.push(asPoint(vertex, "in"));
          pieces.push(piece);
          piece = [];
          if (isEnd) return;
        }
        piece.push(asPoint(vertex, k === 0 && !closed ? "in" : "out"));
      });
    }

    // a closed ring with steps is opened on the first one, even when a
    // single step leaves it in one piece
    const opened = closed && stepIdx.length > 0;
    const changed =
      pieces.length > 1 ||
      opened ||
      vertices.some(
        (vertex) =>
          vertex.inserted ||
          Math.abs(vertex.in.offsetBottom - vertex.own.offsetBottom) > EPS_M ||
          Math.abs(vertex.in.offsetTop - vertex.own.offsetTop) > EPS_M
      );
    if (!changed) continue;

    const touched = vertices.filter((vertex) =>
      [vertex.in, vertex.out].some((side) => side.onSurface || side.onUnderside)
    );
    const offsetsByPointId = {};
    touched.forEach((vertex) => {
      offsetsByPointId[vertex.id] = {
        offsetBottom: vertex.in.offsetBottom,
        offsetTop: vertex.in.offsetTop,
      };
    });
    updates.push({
      wallId: wall.id,
      closed: closed && !opened,
      pieces,
      offsetsByPointId,
    });
    fittedVertexCount += touched.length;
    splitCount += pieces.length - 1;
  }

  return {
    updates,
    fittedWallCount: updates.length,
    fittedVertexCount,
    splitCount,
    approxWallIds,
  };
}
