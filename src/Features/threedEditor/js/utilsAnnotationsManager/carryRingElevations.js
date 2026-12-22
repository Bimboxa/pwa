// Carries the per-point elevations (offsetBottom / offsetTop) of a closed
// ring over to its offset ring (the centerline of a closed CM strip).
//
// offsetPolygon cleans its output (polygon-clipping): the vertices come back
// without their elevations, in another order, and the collinear ones are
// gone — a vertex added in the middle of a straight side to raise the wall
// there (ridge of a level plane) has no twin on the offset ring. So:
// 1. every source vertex is sent to its station on the offset ring: a CORNER
//    of the source ring to the nearest offset vertex (its miter corner), a
//    vertex of a straight side to the nearest point of the offset ring — an
//    existing vertex takes its elevations, a point in the middle of an edge
//    is INSERTED there with them;
// 2. the offset vertices no source vertex reached are interpolated from the
//    source ring (nearest point of its nearest segment).
//
// Pure, pixel space. Returns the offset ring untouched when the source ring
// carries no elevation.

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const hasElevation = (points) =>
  points.some((p) => num(p?.offsetBottom) !== 0 || num(p?.offsetTop) !== 0);

// A miter corner sits at halfWidth / sin(angle / 2) from its source corner:
// up to this many half widths, the nearest offset vertex is that corner.
const MAX_MITER_RATIO = 5;
const COLLINEAR_EPS = 1e-3;

// Does the ring turn at vertex i (false on a straight side)?
function isCorner(ring, i) {
  const n = ring.length;
  const p = ring[(i - 1 + n) % n];
  const s = ring[i];
  const q = ring[(i + 1) % n];
  const l0 = Math.hypot(s.x - p.x, s.y - p.y);
  const l1 = Math.hypot(q.x - s.x, q.y - s.y);
  if (l0 < 1e-9 || l1 < 1e-9) return false;
  const cross =
    ((s.x - p.x) * (q.y - s.y) - (s.y - p.y) * (q.x - s.x)) / l0 / l1;
  return Math.abs(cross) > COLLINEAR_EPS;
}

function nearestVertex(point, ring) {
  let best = null;
  for (const vertex of ring) {
    const distance = Math.hypot(point.x - vertex.x, point.y - vertex.y);
    if (!best || distance < best.distance) best = { vertex, distance };
  }
  return best;
}

// Nearest point of a closed ring: {index (segment start), t, x, y, distance}.
function nearestOnRing(point, ring) {
  let best = null;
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
    const x = a.x + t * dx;
    const y = a.y + t * dy;
    const distance = Math.hypot(point.x - x, point.y - y);
    if (!best || distance < best.distance) {
      best = { index: i, t, x, y, distance };
    }
  }
  return best;
}

/**
 * @param {Array<{x, y, offsetBottom?, offsetTop?}>} sourceRing - closed ring
 *   (no closing duplicate) carrying the elevations
 * @param {Array<{x, y}>} offsetRing - its offset ring (closed, no duplicate)
 * @param {number} halfWidthPx - distance between the two rings (px)
 * @param {number} [epsPx] - a station this close to an offset vertex IS that
 *   vertex
 * @returns {Array<{x, y, offsetBottom, offsetTop}>}
 */
export default function carryRingElevations(
  sourceRing,
  offsetRing,
  halfWidthPx,
  epsPx = 0.01
) {
  const source = (sourceRing ?? []).filter(
    (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)
  );
  if (source.length < 3 || (offsetRing?.length ?? 0) < 3) return offsetRing;
  if (!hasElevation(source)) return offsetRing;

  const ring = offsetRing.map((p) => ({ x: p.x, y: p.y, _set: false }));
  // stations inserted per edge of the offset ring: { [edgeIndex]: [...] }
  const insertedByEdge = new Map();

  const maxMiterPx = MAX_MITER_RATIO * Math.abs(num(halfWidthPx));

  source.forEach((s, i) => {
    const elevations = {
      offsetBottom: num(s.offsetBottom),
      offsetTop: num(s.offsetTop),
    };
    if (isCorner(source, i)) {
      const corner = nearestVertex(s, ring);
      if (corner && corner.distance <= maxMiterPx) {
        Object.assign(corner.vertex, elevations, { _set: true });
        return;
      }
    }
    const hit = nearestOnRing(s, ring);
    if (!hit) return;
    const a = ring[hit.index];
    const b = ring[(hit.index + 1) % ring.length];
    if (Math.hypot(hit.x - a.x, hit.y - a.y) <= epsPx) {
      Object.assign(a, elevations, { _set: true });
    } else if (Math.hypot(hit.x - b.x, hit.y - b.y) <= epsPx) {
      Object.assign(b, elevations, { _set: true });
    } else {
      const list = insertedByEdge.get(hit.index) ?? [];
      list.push({ x: hit.x, y: hit.y, t: hit.t, ...elevations });
      insertedByEdge.set(hit.index, list);
    }
  });

  const result = [];
  ring.forEach((p, i) => {
    if (p._set) {
      result.push({
        x: p.x,
        y: p.y,
        offsetBottom: p.offsetBottom,
        offsetTop: p.offsetTop,
      });
    } else {
      // not the station of a source vertex: the elevation of the source ring
      // in front of it
      const hit = nearestOnRing(p, source);
      const a = source[hit.index];
      const b = source[(hit.index + 1) % source.length];
      result.push({
        x: p.x,
        y: p.y,
        offsetBottom:
          num(a.offsetBottom) +
          hit.t * (num(b.offsetBottom) - num(a.offsetBottom)),
        offsetTop:
          num(a.offsetTop) + hit.t * (num(b.offsetTop) - num(a.offsetTop)),
      });
    }
    const inserted = insertedByEdge.get(i);
    if (inserted) {
      inserted
        .sort((u, v) => u.t - v.t)
        .forEach(({ x, y, offsetBottom, offsetTop }) =>
          result.push({ x, y, offsetBottom, offsetTop })
        );
    }
  });
  return result;
}
