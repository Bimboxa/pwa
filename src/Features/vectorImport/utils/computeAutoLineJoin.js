// Hover « Ligne auto » — join pass of ONE new line with the EXISTING
// annotations, pure geometry, in memory.
//
// The line read from the vectors is a straight wall (detectAutoLines with
// `joinMode: "COLLINEAR"`). Before it is written, it is joined with the walls
// already drawn around it, with the rules of « Joindre »
// (annotations/utils/computeJoinAnnotationEnds.js) and the reaches of the
// « Ligne auto » command (detectAutoLines.js, joinWalls):
//
//   1. each END of the new line and the nearest end of an existing wall —
//      facing it on the same line, or crossing it at a corner: merged into
//      one polyline when the template, the type and the width match (one
//      merge at most), joined by the corner rule otherwise;
//   2. the free ends of the EXISTING walls lying on the new line: T
//      junction, the end enters the band of the new line by 1 cm;
//   3. the free ends of the NEW line facing the side of an existing wall: T
//      junction the other way round.
//
// `line` is the new annotation as a resolved one ({ id, type, points [{ id,
// x, y }], strokeWidth, strokeWidthUnit: "CM", stripOrientation?,
// annotationTemplateId? }), `annotations` the resolved annotations of the
// base map; everything in pixels of the 2D editor.
//
// Returns:
//   - ownMoves [{ pointId, x, y }]: ends of the new line, to apply before it
//     is written;
//   - moves [{ annotationId, pointId, x, y }] and merges: what
//     applyJoinAnnotationsService persists (same shapes as
//     computeJoinAnnotationEnds).
//
// No alias imports: unit tested with `node --test`.

import {
  getEligibleWalls,
  getMergeJunction,
  getWallEnds,
  joinCorner,
  joinT,
  JOIN_OVERLAP_M,
  JOIN_MERGE_COLLINEAR_TOL_M,
} from "../../annotations/utils/computeJoinAnnotationEnds.js";

// Below this |sin(angle)| two directions are parallel.
const PARALLEL_SIN = 0.05;

const cross = (ux, uy, vx, vy) => ux * vy - uy * vx;
const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const bandOf = (item) => item.band[1] - item.band[0];
const isFinitePoint = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);

// True when moving `end` onto `pos` keeps its end segment pointing the same
// way (the end never folds back behind its neighbour).
const keepsDirection = (end, pos) =>
  (pos.x - end.point.x) * end.dir.x + (pos.y - end.point.y) * end.dir.y >
  -end.segmentLength + 1e-6;

// The segments of a wall, as T junction hosts.
function getHosts(wall) {
  const hosts = [];
  for (let k = 0; k < wall.points.length - 1; k++) {
    const a = wall.points[k];
    const b = wall.points[k + 1];
    const len = dist(a, b);
    if (len < 1e-9) continue;
    hosts.push({
      wallId: wall.id,
      a,
      b,
      len,
      dir: { x: (b.x - a.x) / len, y: (b.y - a.y) / len },
      band: wall.band,
      thin: false,
    });
  }
  return hosts;
}

// Position of `end` once it enters the nearest of `hosts` it faces, or null.
function getTPosition(end, hosts, overlapPx) {
  let best = null;
  for (const host of hosts) {
    if (host.wallId === end.wallId) continue;
    const reach = 1.5 * bandOf(host) + 1;
    if (
      end.point.x < Math.min(host.a.x, host.b.x) - reach ||
      end.point.x > Math.max(host.a.x, host.b.x) + reach ||
      end.point.y < Math.min(host.a.y, host.b.y) - reach ||
      end.point.y > Math.max(host.a.y, host.b.y) + reach
    )
      continue;
    const den = cross(end.dir.x, end.dir.y, host.dir.x, host.dir.y);
    if (Math.abs(den) < PARALLEL_SIN) continue;
    const along =
      cross(
        host.a.x - end.point.x,
        host.a.y - end.point.y,
        host.dir.x,
        host.dir.y
      ) / den;
    if (Math.abs(along) > reach) continue;
    const u =
      (end.point.x + end.dir.x * along - host.a.x) * host.dir.x +
      (end.point.y + end.dir.y * along - host.a.y) * host.dir.y;
    if (u < -1 || u > host.len + 1) continue;
    if (!best || Math.abs(along) < Math.abs(best.along))
      best = { host, along, reach };
  }
  if (!best) return null;
  const pos = joinT(end, best.host, overlapPx);
  if (!isFinitePoint(pos) || dist(pos, end.point) > 2 * best.reach) return null;
  return keepsDirection(end, pos) ? pos : null;
}

export default function computeAutoLineJoin({
  line,
  annotations,
  meterByPx,
  mergeIfPossible = true,
}) {
  const result = { ownMoves: [], moves: [], merges: [] };
  if (!(meterByPx > 0) || !line) return result;

  const overlapPx = JOIN_OVERLAP_M / meterByPx;
  const collinearTolPx = Math.max(JOIN_MERGE_COLLINEAR_TOL_M / meterByPx, 1);

  const [own] = getEligibleWalls([line], meterByPx);
  if (!own) return result;
  const others = getEligibleWalls(
    (annotations || []).filter((a) => a && a.id !== line.id),
    meterByPx
  );
  if (others.length === 0) return result;
  const ownEnds = getWallEnds(own);
  const otherEnds = others.flatMap(getWallEnds);

  // Ends already placed (by point id).
  const done = new Set();
  const place = ({ end, pos }) => {
    if (!isFinitePoint(pos) || !keepsDirection(end, pos)) return;
    if (end.wallId === line.id)
      result.ownMoves.push({ pointId: end.pointId, x: pos.x, y: pos.y });
    else
      result.moves.push({
        annotationId: end.wallId,
        pointId: end.pointId,
        x: pos.x,
        y: pos.y,
      });
  };

  // 1. End against end.
  const isPair = (a, b) => {
    const den = cross(a.dir.x, a.dir.y, b.dir.x, b.dir.y);
    const widest = Math.max(bandOf(a), bandOf(b));
    if (Math.abs(den) < PARALLEL_SIN) {
      // Same line, facing each other across a gap of one thickness at most.
      if (a.dir.x * b.dir.x + a.dir.y * b.dir.y >= 0) return false;
      if (dist(a.point, b.point) > 1.15 * widest + 1) return false;
      const offset = Math.abs(
        cross(a.dir.x, a.dir.y, b.point.x - a.point.x, b.point.y - a.point.y)
      );
      return offset <= Math.max(collinearTolPx, widest / 2);
    }
    // Corner: the two end lines cross next to both ends.
    const t =
      cross(b.point.x - a.point.x, b.point.y - a.point.y, b.dir.x, b.dir.y) /
      den;
    const corner = { x: a.point.x + a.dir.x * t, y: a.point.y + a.dir.y * t };
    const reach = 1.5 * widest + 1;
    return dist(corner, a.point) <= reach && dist(corner, b.point) <= reach;
  };
  const pairs = [];
  for (const a of ownEnds)
    for (const b of otherEnds)
      if (isPair(a, b)) pairs.push({ a, b, d: dist(a.point, b.point) });
  pairs.sort((p, q) => p.d - q.d);
  for (const { a, b } of pairs) {
    if (done.has(a.pointId) || done.has(b.pointId)) continue;
    const merge =
      mergeIfPossible && result.merges.length === 0
        ? getMergeJunction(b, a, collinearTolPx)
        : null;
    if (merge) result.merges.push(merge);
    else joinCorner(a, b, overlapPx).forEach(place);
    done.add(a.pointId);
    done.add(b.pointId);
  }
  // A wall merged with the new line is left as it is.
  const mergedWallIds = new Set(
    result.merges.flatMap((merge) => [merge.keepId, merge.dropId])
  );

  // 2. Free ends of the existing walls lying on the new line.
  const ownHosts = getHosts(own);
  for (const end of otherEnds) {
    if (done.has(end.pointId) || mergedWallIds.has(end.wallId)) continue;
    const pos = getTPosition(end, ownHosts, overlapPx);
    if (!pos) continue;
    place({ end, pos });
    done.add(end.pointId);
  }

  // 3. Free ends of the new line facing the side of an existing wall.
  const otherHosts = others
    .filter((wall) => !mergedWallIds.has(wall.id))
    .flatMap(getHosts);
  for (const end of ownEnds) {
    if (done.has(end.pointId)) continue;
    const pos = getTPosition(end, otherHosts, overlapPx);
    if (!pos) continue;
    place({ end, pos });
    done.add(end.pointId);
  }

  return result;
}
