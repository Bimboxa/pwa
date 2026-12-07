import applyInnerLineSegments from "./applyInnerLineSegments";
import { projectOnSegment } from "./buildInnerLineCommit";
import { distanceToRing } from "./clipInnerLinesToRegion";
import { getValidInnerLines } from "./getInnerLineEdges";

const num = (v) => Number(v) || 0;
const endsOf = (line) => [line.points[0].pointId, line.points[1].pointId];

// Extends the inner lines of a POLYGON left hanging on the edge of a cut
// that was just removed (they were clipped there when it was added, see
// clipInnerLinesToRegion).
//
// Inputs:
//   - annotation: the RAW db row AFTER the removal (refs only)
//   - positions: Map<pointId, {x, y}> in image pixels of its refs
//   - removedRing: [{x, y}] the ring of the removed cut, in image pixels
//   - makeId, tolerance (pixels)
//
// A hanging end is an inner point on the removed ring holding ONE user line.
// It is extended straight on to the first of:
//   - another hanging end facing it: the two lines are joined;
//   - an existing inner line: it is split there;
//   - the contour (a vertex is inserted) or the edge of another cut (an
//     inner point is placed on it).
// Two extensions crossing each other both go on, with a shared inner point
// where they cross. A hanging end left as a plain point of a straight line
// is then dissolved, so a line clipped by the cut is one line again.
//
// Returns null when nothing changes, else { pointRows (pixels), updates }.
export default function extendInnerLinesAfterCutRemoval({
  annotation,
  positions,
  removedRing,
  makeId,
  tolerance = 1,
}) {
  if (!annotation || !Array.isArray(removedRing) || removedRing.length < 3)
    return null;
  const at = (id) => positions.get(id);
  const contour = annotation.points || [];
  if (contour.length < 3 || contour.some((ref) => !at(ref.id))) return null;
  const innerPoints = (annotation.innerPoints || []).filter((ref) =>
    at(ref.id)
  );
  const lines = getValidInnerLines(annotation);
  const userLines = lines.filter((line) => !line.isAuto);
  if (userLines.length === 0) return null;

  const linesOf = (id, list) => list.filter((l) => endsOf(l).includes(id));

  // --- 1. Hanging ends -----------------------------------------------------

  const hanging = [];
  for (const ref of innerPoints) {
    const own = linesOf(ref.id, userLines);
    if (own.length !== 1) continue;
    const p = at(ref.id);
    if (distanceToRing(p, removedRing) > tolerance) continue;
    const otherId = endsOf(own[0]).find((id) => id !== ref.id);
    const o = at(otherId);
    const len = Math.hypot(p.x - o.x, p.y - o.y);
    if (!(len > 0)) continue;
    hanging.push({
      ref,
      p,
      line: own[0],
      dir: { x: (p.x - o.x) / len, y: (p.y - o.y) / len },
    });
  }
  if (hanging.length === 0) return null;

  // --- 2. Target of each extension -----------------------------------------

  const ring = contour.map((ref) => at(ref.id));
  const cutRings = (annotation.cuts || [])
    .map((cut) => (cut?.points || []).map((ref) => at(ref.id)).filter(Boolean))
    .filter((r) => r.length >= 3);
  const obstacles = []; // { c, d, isCut }
  const pushRing = (r, isCut) =>
    r.forEach((c, i) => obstacles.push({ c, d: r[(i + 1) % r.length], isCut }));
  pushRing(ring, false);
  cutRings.forEach((r) => pushRing(r, true));

  // Distance along the ray (from, dir) to segment [c, d], else null.
  const rayHit = (from, dir, c, d) => {
    const ex = d.x - c.x;
    const ey = d.y - c.y;
    const denom = dir.x * ey - dir.y * ex;
    if (Math.abs(denom) < 1e-12) return null;
    const wx = c.x - from.x;
    const wy = c.y - from.y;
    const t = (wx * ey - wy * ex) / denom;
    const u = (wx * dir.y - wy * dir.x) / denom;
    const uTol = tolerance / Math.hypot(ex, ey);
    if (!(t > tolerance) || u < -uTol || u > 1 + uTol) return null;
    return t;
  };

  const segments = [];
  for (const end of hanging) {
    const candidates = []; // { t, isCut?, point? }
    for (const other of hanging) {
      if (other === end) continue;
      const wx = other.p.x - end.p.x;
      const wy = other.p.y - end.p.y;
      const t = wx * end.dir.x + wy * end.dir.y;
      const d = Math.abs(wx * end.dir.y - wy * end.dir.x);
      if (t > tolerance && d <= tolerance) candidates.push({ t, point: other });
    }
    for (const line of userLines) {
      if (line === end.line) continue;
      const [a, b] = endsOf(line);
      const t = rayHit(end.p, end.dir, at(a), at(b));
      if (t != null) candidates.push({ t });
    }
    for (const edge of obstacles) {
      const t = rayHit(end.p, end.dir, edge.c, edge.d);
      if (t != null) candidates.push({ t, isCut: edge.isCut });
    }
    if (candidates.length === 0) continue;
    const tMin = Math.min(...candidates.map((c) => c.t));
    const first = candidates.filter((c) => c.t - tMin <= tolerance);
    const facing = first.find((c) => c.point);
    const offsets = {
      offsetTop: num(end.ref.offsetTop),
      offsetBottom: num(end.ref.offsetBottom),
    };
    const target = facing
      ? {
          x: facing.point.p.x,
          y: facing.point.p.y,
          existingPointId: facing.point.ref.id,
        }
      : {
          x: end.p.x + end.dir.x * tMin,
          y: end.p.y + end.dir.y * tMin,
          offsets,
          onCutEdge: first.every((c) => c.isCut),
        };
    segments.push({
      points: [{ x: end.p.x, y: end.p.y, existingPointId: end.ref.id }, target],
      lineProps: end.line.isoHeight ? { isoHeight: end.line.isoHeight } : null,
    });
  }
  if (segments.length === 0) return null;

  const applied = applyInnerLineSegments({
    annotation: { ...annotation, innerPoints, innerLines: lines },
    positions,
    segments,
    makeId,
    tolerance,
  });
  if (applied.pointRows.length === 0 && !applied.updates.innerLines)
    return null;

  // --- 3. Dissolve the hanging ends now inside a straight line -------------

  let nextLines = [...(applied.annotation.innerLines || [])];
  let nextInnerPoints = [...(applied.annotation.innerPoints || [])];
  const pos = applied.positions;
  const offsetsById = new Map();
  for (const ref of [...(applied.annotation.points || []), ...nextInnerPoints])
    offsetsById.set(ref.id, {
      top: num(ref.offsetTop),
      bottom: num(ref.offsetBottom),
    });

  for (const { ref } of hanging) {
    const own = linesOf(ref.id, nextLines);
    if (own.length !== 2 || own.some((l) => l.isAuto)) continue;
    if (Boolean(own[0].isoHeight) !== Boolean(own[1].isoHeight)) continue;
    const a = endsOf(own[0]).find((id) => id !== ref.id);
    const b = endsOf(own[1]).find((id) => id !== ref.id);
    if (a === b) continue;
    const proj = projectOnSegment(pos.get(ref.id), pos.get(a), pos.get(b));
    if (!proj || proj.d > tolerance || proj.t <= 0 || proj.t >= 1) continue;
    // Its heights must be the ones of the straight line (never edited).
    const oa = offsetsById.get(a);
    const ob = offsetsById.get(b);
    const o = offsetsById.get(ref.id);
    const eps = 1e-6;
    if (
      Math.abs(o.top - (oa.top + (ob.top - oa.top) * proj.t)) > eps ||
      Math.abs(o.bottom - (oa.bottom + (ob.bottom - oa.bottom) * proj.t)) > eps
    )
      continue;
    const exists = nextLines.some((l) => {
      const [c, d] = endsOf(l);
      return (c === a && d === b) || (c === b && d === a);
    });
    if (exists) continue;
    nextLines = nextLines
      .filter((l) => l !== own[1])
      .map((l) =>
        l === own[0] ? { ...l, points: [{ pointId: a }, { pointId: b }] } : l
      );
    nextInnerPoints = nextInnerPoints.filter((r) => r.id !== ref.id);
  }

  const liveIds = new Set([
    ...(applied.annotation.points || []).map((r) => r.id),
    ...nextInnerPoints.map((r) => r.id),
  ]);
  return {
    pointRows: applied.pointRows.filter((row) => liveIds.has(row.id)),
    updates: {
      ...applied.updates,
      innerLines: nextLines,
      innerPoints: nextInnerPoints,
    },
  };
}
