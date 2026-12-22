// "Joindre" (JOIN_ANNOTATIONS) tool — pure geometry.
//
// Given the RESOLVED (pixel-space) annotations of a base map and a selection
// rectangle, find the wall ENDS (first / last vertex of an open POLYLINE or
// STRIP) lying inside the rectangle and compute where each end must move,
// ALONG ITS OWN END SEGMENT, so the walls connect cleanly:
//
//   - Corner (two ends): the "penetrating" wall X (thinner band, tie → the
//     end currently closest to the centerline intersection) is extended until
//     its whole thickness sits inside the other wall Y's band, its outer
//     corner flush with Y's far edge (covers the corner, no wedge gap). Y is
//     then extended / shortened so its shallowest corner enters X's band by
//     1 cm (JOIN_OVERLAP_M).
//   - T (one end + a wall crossing the rectangle): the end enters the host
//     band by 1 cm the same way; the host is untouched.
//   - Near-parallel ends: both ends are pulled to the midpoint between them
//     (projected on their own line).
//   - Mutual extension (one end left, no wall on its way): the end and the
//     segments of the other walls that stop inside the rectangle are BOTH
//     prolonged; where the two lines meet, the end enters the prolonged band
//     by 1 cm like a T. The other wall is untouched (its band already covers
//     the outside of a corner).
//
// Arcs: an end whose end segment is an arc (square → circle → square points)
// leaves along the TANGENT of the arc and its new position stays on the
// circle — the arc is prolonged, never bent.
//
// With `mergeIfPossible`, a pair of ends whose walls share the same template
// (or have no template at all and the same colour), the same type and the
// same width is MERGED instead: the two walls
// become one polyline with a single junction vertex at the intersection of
// the two end segments (or, for parallel ends that are collinear within
// JOIN_MERGE_COLLINEAR_TOL_M, at their midpoint). Such pairs are returned in
// `merges` (persisted by applyJoinAnnotationMergesService); every other pair
// falls back to the corner rule above.
//
// Band model: for a wall direction d (unit) the LEFT normal is n = (-d.y,
// d.x) — the convention of offsetPolylineAsPolygons / getStripDistancePx. A
// POLYLINE band is centred ([-w/2, +w/2]); a STRIP band is one-sided,
// [min(0, dist), max(0, dist)] with dist signed by stripOrientation, expressed
// along the PATH direction. An end at the FIRST vertex walks the path
// backwards, so its band interval is mirrored.
//
// Thin lines: a POLYLINE whose width is NOT physical (strokeWidthUnit "PX")
// has no band — it is a zero-width line. Whenever a pair involves a thin line,
// both ends are simply extended / shortened along their own end segment up to
// the intersection of the two centerlines (T: the end stops on the host
// centerline). With `mergeIfPossible`, two thin lines of the same width and
// the same template — or both without any template, same colour — are merged.
//
// The input points are never mutated. No alias imports: this module is unit
// tested with `node --test`.

import { makeInRect, makeSegmentCrossesRect } from "./segmentCrossesRect.js";

export const JOIN_OVERLAP_M = 0.01;

// Merge rule — parallel end segments must be collinear within this distance.
export const JOIN_MERGE_COLLINEAR_TOL_M = 0.01;

// Below this |sin(angle)| two ends are treated as parallel.
const PARALLEL_SIN_EPS = 0.05;

const EPS = 1e-9;

// helpers

const isFinitePoint = (p) =>
  Boolean(p) && Number.isFinite(p.x) && Number.isFinite(p.y);

const unit = (from, to) => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < EPS) return null;
  return { x: dx / len, y: dy / len };
};

const leftNormal = (d) => ({ x: -d.y, y: d.x });
const dot = (u, v) => u.x * v.x + u.y * v.y;
const cross = (u, v) => u.x * v.y - u.y * v.x;
const add = (p, d, t) => ({ x: p.x + d.x * t, y: p.y + d.y * t });
const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

// Intersection of the infinite lines p + t·d and q + u·e. Returns null when
// (near) parallel.
const lineIntersection = (p, d, q, e) => {
  const den = cross(d, e);
  if (Math.abs(den) < EPS) return null;
  const t = cross({ x: q.x - p.x, y: q.y - p.y }, e) / den;
  return add(p, d, t);
};

// Circle through three points, or null when they are aligned.
const circleThrough = (p0, p1, p2) => {
  const d =
    2 * (p0.x * (p1.y - p2.y) + p1.x * (p2.y - p0.y) + p2.x * (p0.y - p1.y));
  if (Math.abs(d) < EPS) return null;
  const s0 = p0.x * p0.x + p0.y * p0.y;
  const s1 = p1.x * p1.x + p1.y * p1.y;
  const s2 = p2.x * p2.x + p2.y * p2.y;
  const center = {
    x: (s0 * (p1.y - p2.y) + s1 * (p2.y - p0.y) + s2 * (p0.y - p1.y)) / d,
    y: (s0 * (p2.x - p1.x) + s1 * (p0.x - p2.x) + s2 * (p1.x - p0.x)) / d,
  };
  const r = dist(center, p0);
  return Number.isFinite(r) && r > EPS ? { center, r } : null;
};

// Arc carried by the end segment of a wall: `end` and `far` are the square
// points of a square → circle → square run, `mid` its circle point. `sense`
// orients the tangent so that it leaves the arc at `end`.
const getEndArc = (end, mid, far) => {
  if (mid?.type !== "circle" || !far || far.type === "circle") return null;
  const circle = circleThrough(end, mid, far);
  if (!circle) return null;
  const radial = unit(circle.center, end);
  if (!radial) return null;
  const outwards = { x: end.x - mid.x, y: end.y - mid.y };
  const sense = dot(leftNormal(radial), outwards) >= 0 ? 1 : -1;
  return { ...circle, sense };
};

// Outward tangent of `arc` at the point of its circle facing `p`.
const getArcTangent = (arc, p) => {
  const radial = unit(arc.center, p);
  if (!radial) return null;
  const n = leftNormal(radial);
  return { x: n.x * arc.sense, y: n.y * arc.sense };
};

// The end once slid along its arc next to `pos` (radial projection), with
// the tangent there as its direction.
const slideOnArc = (end, pos) => {
  const radial = unit(end.arc.center, pos);
  if (!radial) return end;
  const point = add(end.arc.center, radial, end.arc.r);
  const dir = getArcTangent(end.arc, point);
  if (!dir) return end;
  return {
    ...end,
    point,
    dir,
    segmentLength: end.neighbor ? dist(end.neighbor, point) : end.segmentLength,
  };
};

const ARC_MAX_ITERATIONS = 8;
const ARC_TOLERANCE_PX = 1e-3;

// Runs `compute(ends) → [{ end, pos }]` (a rule written for straight ends) so
// that the arc ends follow their circle: the rule is solved on the tangent,
// the end is slid onto the circle next to the result, and so on until the
// result lies on the circle.
const followArcs = (ends, compute) => {
  if (!ends.some((end) => end.arc)) return compute(ends);
  let current = ends;
  let placements = [];
  for (let k = 0; k < ARC_MAX_ITERATIONS; k++) {
    placements = compute(current);
    let gap = 0;
    current = current.map((end) => {
      if (!end.arc) return end;
      const placement = placements.find((p) => p.end.pointId === end.pointId);
      if (!placement || !isFinitePoint(placement.pos)) return end;
      const slid = slideOnArc(end, placement.pos);
      gap = Math.max(gap, dist(slid.point, placement.pos));
      return slid;
    });
    if (gap < ARC_TOLERANCE_PX) break;
  }
  return placements.map(({ end, pos }) => {
    const k = current.findIndex((e) => e.pointId === end.pointId);
    return { end: ends[k], pos: end.arc ? current[k].point : pos };
  });
};

// Same as isOpeningAnnotation (Features/annotations/utils) — inlined so this
// module stays alias-import free.
const isOpening = (a) =>
  a?.drawingShape === "OPENING" ||
  (Boolean(a?.isOpening) && a?.points?.length === 2);

// Band interval of a wall along the LEFT normal of its path direction.
const getPathBand = (annotation, meterByPx) => {
  const {
    strokeWidth,
    strokeWidthUnit,
    type,
    stripOrientation = 1,
  } = annotation;
  if (strokeWidthUnit !== "CM") return null;
  const w = (Number(strokeWidth) * 0.01) / meterByPx;
  if (!(w > 0)) return null;
  if (type === "STRIP") {
    const d = w * (stripOrientation < 0 ? -1 : 1);
    return [Math.min(0, d), Math.max(0, d)];
  }
  return [-w / 2, w / 2];
};

// A POLYLINE with a non-physical (PX) width: joined as a zero-width line.
const isThinLine = (annotation) =>
  annotation?.type === "POLYLINE" && annotation?.strokeWidthUnit !== "CM";

const THIN_BAND = [0, 0];

const mirrorBand = (band) => [-band[1], -band[0]];
const bandWidth = (band) => band[1] - band[0];

// Move wall `x`'s end so its whole thickness sits inside wall `y`'s band, its
// outer corner flush with y's far edge. Returns the new end position.
const penetrateFully = (x, y, I) => {
  const nX = leftNormal(x.dir);
  const nY = leftNormal(y.dir);
  const a = dot(x.dir, nY);
  const b = dot(nX, nY);
  const corners = [x.band[0] * b, x.band[1] * b];
  const s =
    a > 0
      ? (y.band[1] - Math.max(...corners)) / a
      : (y.band[0] - Math.min(...corners)) / a;
  return add(I, x.dir, s);
};

// Move wall `y`'s end so its shallowest corner enters wall `x`'s band by
// `overlapPx`, without letting its deepest corner leave x's far edge. When
// `xEnd` (x's own end position) is given, x's band is FINITE: it stops at
// the end cap through xEnd, perpendicular to x.dir — both corners of y must
// also stay `overlapPx` behind that cap, otherwise y's outer corner pokes out
// past x's cap and leaves a wedge gap at the corner. t is the signed
// distance along y.dir from the centerline intersection I; larger t = deeper.
const enterBand = (y, x, I, overlapPx, xEnd = null) => {
  const nX = leftNormal(x.dir);
  const nY = leftNormal(y.dir);
  const a = dot(y.dir, nX);
  const b = dot(nY, nX);
  let lo = -Infinity;
  let hi = Infinity;
  const addLower = (v) => {
    lo = Math.max(lo, v);
  };
  const addUpper = (v) => {
    hi = Math.min(hi, v);
  };

  // Lateral: offset(t) = t·a + o·b must stay inside x's band, with the
  // overlap margin on the near edge (the one y meets first).
  const min = x.band[0] + (a > 0 ? overlapPx : 0);
  const max = x.band[1] - (a < 0 ? overlapPx : 0);
  for (const o of y.band) {
    const c = o * b;
    if (a > 0) {
      addLower((min - c) / a);
      addUpper((max - c) / a);
    } else {
      addLower((max - c) / a);
      addUpper((min - c) / a);
    }
  }

  // Cap: along(t) = (I − xEnd)·x.dir + t·g + o·h must be ≤ −overlapPx.
  if (xEnd) {
    const base = dot({ x: I.x - xEnd.x, y: I.y - xEnd.y }, x.dir);
    const g = dot(y.dir, x.dir);
    const h = dot(nY, x.dir);
    // y (almost) perpendicular to x: sliding along y does not move its
    // corners along x, the cap cannot be honoured (dividing by a tiny g
    // would send the end far away).
    if (Math.abs(g) >= PARALLEL_SIN_EPS) {
      for (const o of y.band) {
        const rhs = -overlapPx - base - o * h;
        if (g > 0) addUpper(rhs / g);
        else addLower(rhs / g);
      }
    }
  }

  // Shallowest end satisfying every constraint; when they conflict, never
  // poke out (upper bound wins).
  const t = lo <= hi ? lo : hi;
  return add(I, y.dir, t);
};

const projectOnLine = (m, p, d) =>
  add(p, d, dot({ x: m.x - p.x, y: m.y - p.y }, d));

// True when moving `end` onto `pos` would fold its end segment back behind
// the neighbouring vertex.
const foldsBack = (end, pos) =>
  dot({ x: pos.x - end.point.x, y: pos.y - end.point.y }, end.dir) <=
  -end.segmentLength + EPS;

const joinStraightCorner = (e1, e2, overlapPx) => {
  const sinT = Math.abs(cross(e1.dir, e2.dir));
  const I =
    sinT >= PARALLEL_SIN_EPS
      ? lineIntersection(e1.point, e1.dir, e2.point, e2.dir)
      : null;
  // Thin line involved: both ends meet at the centerline intersection.
  if (I && (e1.thin || e2.thin)) {
    if (foldsBack(e1, I) || foldsBack(e2, I)) return [];
    return [
      { end: e1, pos: I },
      { end: e2, pos: I },
    ];
  }
  if (!I) {
    const m = {
      x: (e1.point.x + e2.point.x) / 2,
      y: (e1.point.y + e2.point.y) / 2,
    };
    return [
      { end: e1, pos: projectOnLine(m, e1.point, e1.dir) },
      { end: e2, pos: projectOnLine(m, e2.point, e2.dir) },
    ];
  }
  const w1 = bandWidth(e1.band);
  const w2 = bandWidth(e2.band);
  let x = e1;
  let y = e2;
  if (
    w2 < w1 - EPS ||
    (Math.abs(w2 - w1) <= EPS && dist(e2.point, I) < dist(e1.point, I))
  ) {
    x = e2;
    y = e1;
  }
  const xPos = penetrateFully(x, y, I);
  return [
    { end: x, pos: xPos },
    { end: y, pos: enterBand(y, x, I, overlapPx, xPos) },
  ];
};

const joinCorner = (e1, e2, overlapPx) =>
  followArcs([e1, e2], ([a, b]) => joinStraightCorner(a, b, overlapPx));

// Merge rule ("Fusionner si possible"): when both ends belong to distinct
// walls of the same template and width, return the merge record describing
// how the two walls chain into one — or null when the pair must fall back to
// the corner rule. `collinearTolPx` bounds the lateral offset of parallel
// ends. The survivor (`keep`) is the wall with the most points (tie → e1) and
// is never reversed; the absorbed wall (`drop`) is reversed when needed.
const getMergeJunction = (e1, e2, collinearTolPx) => {
  if (e1.wallId === e2.wallId) return null;
  const a1 = e1.ann;
  const a2 = e2.ann;
  if (!a1 || !a2) return null;
  if (a1.type !== a2.type) return null;
  if (e1.thin !== e2.thin) return null;
  // Two walls WITHOUT any template (« Dessin » tool) merge too: their style
  // lives on the annotation, so they must share the same colour.
  const t1 = a1.annotationTemplateId || null;
  const t2 = a2.annotationTemplateId || null;
  if (t1 !== t2) return null;
  if (!t1 && (a1.strokeColor || null) !== (a2.strokeColor || null)) return null;
  if ((a1.strokeWidthUnit || null) !== (a2.strokeWidthUnit || null))
    return null;
  if (Math.abs(Number(a1.strokeWidth) - Number(a2.strokeWidth)) > 1e-6)
    return null;

  // Junction point.
  let junction = null;
  const sinT = Math.abs(cross(e1.dir, e2.dir));
  if (sinT >= PARALLEL_SIN_EPS) {
    junction = lineIntersection(e1.point, e1.dir, e2.point, e2.dir);
    if (!junction) return null;
    // The moved vertex must not fold back behind its neighbour.
    for (const e of [e1, e2]) {
      const t = dot(
        { x: junction.x - e.point.x, y: junction.y - e.point.y },
        e.dir
      );
      if (t <= -e.segmentLength) return null;
    }
  } else {
    // Parallel: the ends must face each other across the gap and lie on the
    // same line (within tolerance).
    if (dot(e1.dir, e2.dir) >= 0) return null;
    const off12 = Math.abs(
      cross(e1.dir, { x: e2.point.x - e1.point.x, y: e2.point.y - e1.point.y })
    );
    const off21 = Math.abs(
      cross(e2.dir, { x: e1.point.x - e2.point.x, y: e1.point.y - e2.point.y })
    );
    if (off12 > collinearTolPx || off21 > collinearTolPx) return null;
    const m = {
      x: (e1.point.x + e2.point.x) / 2,
      y: (e1.point.y + e2.point.y) / 2,
    };
    junction = projectOnLine(m, e1.point, e1.dir);
  }
  if (!isFinitePoint(junction)) return null;

  // Survivor / absorbed + chaining orientation.
  let keep = e1;
  let drop = e2;
  if (e2.pointCount > e1.pointCount) {
    keep = e2;
    drop = e1;
  }
  const attachAtStart = keep.endIndex === "FIRST";
  const reverseDropped = attachAtStart
    ? drop.endIndex === "FIRST"
    : drop.endIndex === "LAST";

  // STRIP: the band must stay on the same side once the paths are chained.
  if (a1.type === "STRIP") {
    const orient = (a) => ((a.stripOrientation ?? 1) < 0 ? -1 : 1);
    const dropSide = orient(drop.ann) * (reverseDropped ? -1 : 1);
    if (orient(keep.ann) !== dropSide) return null;
  }

  return {
    keepId: keep.wallId,
    keepEndPointId: keep.pointId,
    dropId: drop.wallId,
    dropEndPointId: drop.pointId,
    junction,
    attachAtStart,
    reverseDropped,
  };
};

// T junction: `end` enters the host segment's band by overlapPx. Returns the
// new end position or null when the lines are parallel.
const joinStraightT = (end, host, overlapPx) => {
  const sinT = Math.abs(cross(end.dir, host.dir));
  if (sinT < PARALLEL_SIN_EPS) return null;
  const I = lineIntersection(end.point, end.dir, host.a, host.dir);
  if (!I) return null;
  if (end.thin || host.thin) return foldsBack(end, I) ? null : I;
  return enterBand(end, host, I, overlapPx);
};

const joinT = (end, host, overlapPx) => {
  const [placement] = followArcs([end], ([e]) => {
    const pos = joinStraightT(e, host, overlapPx);
    return pos ? [{ end: e, pos }] : [];
  });
  return placement ? placement.pos : null;
};

// Open POLYLINE / STRIP walls with a physical (CM) width — plus, with
// `includeThin`, the open POLYLINEs with a PX width (zero-width lines).
const getEligibleWalls = (
  annotations,
  meterByPx,
  skipped = [],
  { includeThin = false } = {}
) => {
  const walls = [];
  for (const a of annotations) {
    if (!a || (a.type !== "POLYLINE" && a.type !== "STRIP")) continue;
    if (a.closeLine || isOpening(a)) continue;
    const points = (a.points || []).filter(isFinitePoint);
    if (points.length < 2) continue;
    const first = points[0];
    const last = points[points.length - 1];
    if (a.type === "STRIP" && dist(first, last) < EPS) continue;
    const thin = includeThin && isThinLine(a);
    const band = thin ? THIN_BAND : getPathBand(a, meterByPx);
    if (!band) {
      skipped.push({ annotationId: a.id, reason: "PX_WIDTH" });
      continue;
    }
    walls.push({ id: a.id, ann: a, points, band, thin });
  }
  return walls;
};

// The two ends (first / last vertex) of a wall, each with the direction of
// its end segment pointing outwards.
const getWallEnds = (wall) => {
  const { points } = wall;
  const n = points.length;
  const first = points[0];
  const last = points[n - 1];
  const ends = [];
  if (first.id) {
    const arc = getEndArc(first, points[1], points[2]);
    const dir = (arc && getArcTangent(arc, first)) || unit(points[1], first);
    if (dir)
      ends.push({
        wallId: wall.id,
        ann: wall.ann,
        thin: Boolean(wall.thin),
        pointId: first.id,
        point: first,
        neighbor: points[1],
        arc,
        dir,
        band: mirrorBand(wall.band),
        segmentKey: `${wall.id}::0`,
        endIndex: "FIRST",
        segmentLength: dist(points[1], first),
        pointCount: n,
      });
  }
  if (last.id) {
    const arc = getEndArc(last, points[n - 2], points[n - 3]);
    const dir = (arc && getArcTangent(arc, last)) || unit(points[n - 2], last);
    if (dir)
      ends.push({
        wallId: wall.id,
        ann: wall.ann,
        thin: Boolean(wall.thin),
        pointId: last.id,
        point: last,
        neighbor: points[n - 2],
        arc,
        dir,
        band: wall.band,
        segmentKey: `${wall.id}::${n - 2}`,
        endIndex: "LAST",
        segmentLength: dist(points[n - 2], last),
        pointCount: n,
      });
  }
  return ends;
};

// Merges between the ends of ONE annotation and the nearest mergeable end of
// another wall within `reachPx` (same merge rule as « Fusionner si possible »).
// Used when a freshly created segment touches an existing wall of the same
// template and width. `endPointIds` restricts which ends of `annotation` may
// merge. The other wall is listed first, so at equal point counts it is the
// survivor and `annotation` is absorbed. At most one merge per end.
export function computeMergesForAnnotation({
  annotation,
  annotations,
  meterByPx,
  reachPx,
  endPointIds = null,
}) {
  if (!(meterByPx > 0) || !annotation) return [];
  const collinearTolPx = JOIN_MERGE_COLLINEAR_TOL_M / meterByPx;
  const [own] = getEligibleWalls([annotation], meterByPx);
  if (!own) return [];
  const otherEnds = getEligibleWalls(
    (annotations || []).filter((a) => a?.id !== annotation.id),
    meterByPx
  ).flatMap(getWallEnds);
  const merges = [];
  const usedWalls = new Set();
  for (const end of getWallEnds(own)) {
    if (endPointIds && !endPointIds.has(end.pointId)) continue;
    let best = null;
    for (const other of otherEnds) {
      if (usedWalls.has(other.wallId)) continue;
      const d = dist(end.point, other.point);
      if (d > reachPx || (best && d >= best.d)) continue;
      const merge = getMergeJunction(other, end, collinearTolPx);
      if (merge) best = { d, merge, wallId: other.wallId };
    }
    if (!best) continue;
    usedWalls.add(best.wallId);
    merges.push(best.merge);
  }
  return merges;
}

// main

export default function computeJoinAnnotationEnds({
  annotations,
  rect,
  meterByPx,
  mergeIfPossible = false,
}) {
  const skipped = [];
  const merges = [];
  if (!(meterByPx > 0))
    return { moves: [], merges, skipped, reason: "NO_SCALE" };
  if (!rect || !Array.isArray(annotations))
    return { moves: [], merges, skipped, reason: "NO_END" };

  const overlapPx = JOIN_OVERLAP_M / meterByPx;
  const collinearTolPx = JOIN_MERGE_COLLINEAR_TOL_M / meterByPx;
  const inRect = makeInRect(rect);
  const segmentCrossesRect = makeSegmentCrossesRect(rect);

  // 1. Eligible walls.
  const walls = getEligibleWalls(annotations, meterByPx, skipped, {
    includeThin: true,
  });

  // 2. Ends inside the rectangle.
  const ends = walls.flatMap(getWallEnds).filter((end) => inRect(end.point));
  if (ends.length === 0)
    return { moves: [], merges, skipped, reason: "NO_END" };

  // 3. Greedy pairing of the closest ends (never both ends of one segment).
  const pairs = [];
  for (let i = 0; i < ends.length; i++) {
    for (let j = i + 1; j < ends.length; j++) {
      if (ends[i].segmentKey === ends[j].segmentKey) continue;
      pairs.push({ i, j, d: dist(ends[i].point, ends[j].point) });
    }
  }
  pairs.sort((p, q) => p.d - q.d);
  const used = new Set();
  const placements = [];
  for (const { i, j } of pairs) {
    if (used.has(i) || used.has(j)) continue;
    used.add(i);
    used.add(j);
    const merge = mergeIfPossible
      ? getMergeJunction(ends[i], ends[j], collinearTolPx)
      : null;
    if (merge) merges.push(merge);
    else placements.push(...joinCorner(ends[i], ends[j], overlapPx));
  }

  // 4. Leftover ends → T junction against a crossing segment of another wall.
  // When the end meets no segment, the segments stopping inside the
  // rectangle (or within one band width of it: the path of a STRIP runs on
  // one face of its wall) are prolonged too (mutual extension): the end is
  // only ever extended, and neither line runs further than the diagonal of
  // the rectangle.
  const maxExtensionPx = Math.hypot(rect.width, rect.height);
  const leftovers = ends.filter((_, k) => !used.has(k));
  for (const end of leftovers) {
    let best = null;
    let bestExtended = null;
    for (const wall of walls) {
      if (wall.id === end.wallId) continue;
      const { points } = wall;
      const margin = bandWidth(wall.band);
      const stopsInRect = makeInRect({
        x: rect.x - margin,
        y: rect.y - margin,
        width: rect.width + 2 * margin,
        height: rect.height + 2 * margin,
      });
      for (let k = 0; k < points.length - 1; k++) {
        const a = points[k];
        const b = points[k + 1];
        const crossesRect = segmentCrossesRect(a, b);
        if (!crossesRect && !stopsInRect(a) && !stopsInRect(b)) continue;
        const dir = unit(a, b);
        if (!dir) continue;
        const host = { a, b, dir, band: wall.band, thin: wall.thin };
        const I = lineIntersection(end.point, end.dir, a, dir);
        if (!I) continue;
        // The intersection must fall on the host segment (band tolerance).
        const tol = Math.max(bandWidth(wall.band), overlapPx);
        const u = dot({ x: I.x - a.x, y: I.y - a.y }, dir);
        const len = dist(a, b);
        const signedAlong = dot(
          { x: I.x - end.point.x, y: I.y - end.point.y },
          end.dir
        );
        if (u < -tol || u > len + tol) {
          // The lines meet on the prolongation of the host segment.
          const hostExtension = u < 0 ? -u : u - len;
          if (!stopsInRect(u < 0 ? a : b)) continue;
          if (Math.abs(cross(end.dir, dir)) < PARALLEL_SIN_EPS) continue;
          if (signedAlong < -tol || signedAlong > maxExtensionPx) continue;
          if (hostExtension > maxExtensionPx) continue;
          const cost = Math.abs(signedAlong) + hostExtension;
          if (!bestExtended || cost < bestExtended.cost)
            bestExtended = { host, cost };
          continue;
        }
        if (!crossesRect) continue;
        const along = Math.abs(signedAlong);
        if (!best || along < best.along) best = { host, along };
      }
    }
    if (!best) best = bestExtended;
    if (!best) continue;
    const pos = joinT(end, best.host, overlapPx);
    if (pos) placements.push({ end, pos });
  }

  const moves = placements
    .filter(({ pos }) => isFinitePoint(pos))
    .map(({ end, pos }) => ({
      annotationId: end.wallId,
      pointId: end.pointId,
      x: pos.x,
      y: pos.y,
    }));

  return {
    moves,
    merges,
    skipped,
    reason: moves.length === 0 && merges.length === 0 ? "NO_TARGET" : undefined,
  };
}

// Building blocks of the join rules, for the callers that join walls held in
// memory without a selection rectangle (« Ligne auto »:
// Features/vectorImport/utils/detectAutoLines.js).
export { getEligibleWalls, getWallEnds, getMergeJunction, joinCorner, joinT };
