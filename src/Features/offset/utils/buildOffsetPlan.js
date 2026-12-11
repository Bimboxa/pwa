// What the « Offset » command does on ONE annotation, in the pixel frame of
// its base map: the offset geometry of the picked line and what it becomes
// (OFFSET_KINDS). Shared by the live preview and the commit, 2D and 3D.
//
// Conventions
// - a ring / line is an array of CONTROL points {x, y, type?} (S-C-S arcs:
//   the "circle" point is ON the arc), without closing duplicate;
// - the signed distance is positive on the LEFT of travel — normal
//   (-ty, tx), the convention of offsetControlPolyline;
// - « toward the matter »: inside the contour, outside an opening (cut).
//
// Scopes (EDGE_SCOPE_MODES)
// - SEGMENT: the picked segment. On a surface its ends SLIDE along the two
//   neighboring edges (or their extension), like the offset of the whole
//   loop limited to that segment; a neighbor that is an arc, parallel to the
//   segment or too grazing falls back to a plain perpendicular translation.
//   A segment of an arc is not offset alone: the whole arc on a POLYLINE,
//   the whole loop on a surface;
// - CONTINUOUS: the picked loop (contour or opening) / the whole polyline;
// - ANNOTATION: the contour and every opening, all toward the matter or all
//   toward the void.
//
// An INNER line of a surface (target.source "INNER", segmentIndex = its
// index in annotation.innerLines) is offset into other inner lines, on
// either side: the line alone (SEGMENT, plain perpendicular translation) or
// its whole chain (getInnerLineChain); refused when it leaves the surface.
//
// Pure: node-testable, relative imports only.

import { expandArcsInPath } from "../../geometry/utils/arcSampling.js";
import offsetControlPolyline from "../../geometry/utils/offsetControlPolyline.js";
import { EDGE_SCOPE_MODES } from "../../meshPaint/constants/edgeScopeModes.js";

import {
  OFFSET_KINDS,
  OFFSET_REFUSALS,
  OFFSET_SOURCES,
} from "../constants/offsetConstants.js";

import getInnerLineChain, {
  getInnerLineSegments,
} from "./getInnerLineChain.js";

const EPS = 1e-9;
// A sliding end further than this many distances from its perpendicular
// position falls back to it (grazing neighbor).
const SLIDE_LIMIT = 8;
const ARC_SAMPLES = 8;

const isCircle = (p) => p?.type === "circle";

function signedArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    area += p.x * q.y - q.x * p.y;
  }
  return area / 2;
}

// Left normal of a → b (null: no length).
function leftNormal(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < EPS) return null;
  return { x: -dy / length, y: dx / length };
}

// Signed distance (left of travel positive) of a point to the LINE a → b.
export function getSignedDistanceToSegment(point, a, b) {
  const normal = leftNormal(a, b);
  if (!normal) return 0;
  return (point.x - a.x) * normal.x + (point.y - a.y) * normal.y;
}

function intersectLines(p, d, q, e) {
  const det = d.x * e.y - d.y * e.x;
  if (Math.abs(det) < EPS) return null;
  const t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / det;
  return { x: p.x + d.x * t, y: p.y + d.y * t };
}

const flatten = (points, closed) =>
  expandArcsInPath(points, ARC_SAMPLES, closed).map(({ x, y }) => ({ x, y }));

// The offset ring keeps its orientation and none of its straight edges flips
// (an inward offset larger than the ring allows does).
function isRingOffsetValid(ring, offset) {
  const before = signedArea(ring);
  const after = signedArea(offset);
  if (Math.abs(after) < EPS || before > 0 !== after > 0) return false;
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    if (isCircle(ring[i]) || isCircle(ring[j])) continue;
    const dot =
      (ring[j].x - ring[i].x) * (offset[j].x - offset[i].x) +
      (ring[j].y - ring[i].y) * (offset[j].y - offset[i].y);
    if (dot <= EPS) return false;
  }
  return true;
}

function getLoops(annotation) {
  const loops = [];
  const points = annotation?.points ?? [];
  if (annotation?.type === "POLYGON") {
    if (points.length >= 3) {
      loops.push({ source: OFFSET_SOURCES.CONTOUR, ring: points });
    }
    (annotation.cuts ?? []).forEach((cut, cutIndex) => {
      if ((cut?.points?.length ?? 0) >= 3) {
        loops.push({
          source: OFFSET_SOURCES.CUT,
          cutIndex,
          ring: cut.points,
        });
      }
    });
  }
  return loops;
}

// `signed` (left positive) goes toward the matter of the loop.
function isTowardMatter(loop, signed) {
  const leftIsInside = signedArea(loop.ring) > 0;
  const towardInside = signed > 0 === leftIsInside;
  return loop.source === OFFSET_SOURCES.CUT ? !towardInside : towardInside;
}

// Signed distance giving `towardMatter` on a loop.
function getLoopSigned(loop, distance, towardMatter) {
  const leftIsInside = signedArea(loop.ring) > 0;
  const towardInside =
    loop.source === OFFSET_SOURCES.CUT ? !towardMatter : towardMatter;
  return towardInside === leftIsInside ? distance : -distance;
}

const refuse = (reason) => ({ refused: reason });

function isInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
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

// The middle of every segment of the path is in the matter of the surface.
function isPathInSurface(points, closed, loops) {
  const rings = loops.map((loop) => ({
    source: loop.source,
    ring: flatten(loop.ring, true),
  }));
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    for (const { source, ring } of rings) {
      const inside = isInRing(mid, ring);
      if (source === OFFSET_SOURCES.CUT ? inside : !inside) return false;
    }
  }
  return true;
}

function buildInnerLinePlan({ annotation, target, scope, signed, distance }) {
  const segment = getInnerLineSegments(annotation).find(
    (item) => item.index === target.segmentIndex
  );
  if (!segment) return refuse(OFFSET_REFUSALS.NO_GEOMETRY);
  let points;
  let closed = false;
  const chain =
    scope === EDGE_SCOPE_MODES.SEGMENT
      ? null
      : getInnerLineChain(annotation, target.segmentIndex);
  if (chain && chain.points.length > 2) {
    closed = chain.closed;
    const control = chain.points.map(({ x, y }) => ({ x, y, type: "square" }));
    const offset = offsetControlPolyline(control, signed, closed);
    if (
      offset.length !== control.length ||
      (closed && !isRingOffsetValid(control, offset))
    ) {
      return refuse(OFFSET_REFUSALS.TOO_LARGE);
    }
    points = offset.map(({ x, y }) => ({ x, y }));
  } else {
    const normal = leftNormal(segment.a, segment.b);
    if (!normal) return refuse(OFFSET_REFUSALS.NO_GEOMETRY);
    points = [segment.a, segment.b].map((p) => ({
      x: p.x + normal.x * signed,
      y: p.y + normal.y * signed,
    }));
  }
  if (!isPathInSurface(points, closed, getLoops(annotation))) {
    return refuse(OFFSET_REFUSALS.OUTSIDE);
  }
  return {
    kind: OFFSET_KINDS.INNER_LINE,
    distance,
    towardMatter: true,
    paths: [{ points, closed }],
    previews: [{ points, closed }],
  };
}

// One end of the offset segment of a surface: on the neighboring edge
// `from → corner` (or its extension past the corner), else perpendicular.
function slideEnd({ corner, neighbor, perpendicular, direction, limit }) {
  if (!neighbor || isCircle(neighbor)) return perpendicular;
  const along = { x: corner.x - neighbor.x, y: corner.y - neighbor.y };
  const hit = intersectLines(perpendicular, direction, neighbor, along);
  if (!hit) return perpendicular;
  const reach = Math.hypot(hit.x - perpendicular.x, hit.y - perpendicular.y);
  if (reach > limit) return perpendicular;
  // Before the neighbor's far end: the edge is too short to carry the end.
  const t =
    ((hit.x - neighbor.x) * along.x + (hit.y - neighbor.y) * along.y) /
    (along.x * along.x + along.y * along.y || 1);
  return t <= EPS ? perpendicular : hit;
}

/**
 * @param {object} params
 * @param {object} params.annotation - RESOLVED annotation (pixel points):
 *   {type: "POLYLINE"|"POLYGON", points, closeLine?, cuts?}
 * @param {{source: "LINE"|"CONTOUR"|"CUT"|"INNER", cutIndex?: number,
 *   segmentIndex: number}} params.target - the picked segment: index of its
 *   start point in its ring
 * @param {"SEGMENT"|"CONTINUOUS"|"ANNOTATION"} params.scope
 * @param {number} params.signedDistance - pixels, left of travel of the
 *   picked segment positive
 * @returns {{refused: string} | {
 *   kind: string, distance: number, towardMatter: boolean|null,
 *   polyline?: {points: Array<{x, y, type?}>, closed: boolean},
 *   loops?: Array<{source, cutIndex?, ring: Array<{x, y, type}>}>,
 *   segment?: {source, cutIndex?, index: number, a: {x, y}, b: {x, y}},
 *   paths?: Array<{points: Array<{x, y}>, closed: boolean}>,
 *   previews: Array<{points: Array<{x, y}>, closed: boolean}>}}
 *   - polyline (NEW_POLYLINE): the control points of the new line;
 *   - loops (ring offsets of a surface): each offset ring maps 1:1 the
 *     points of its source ring;
 *   - segment (segment offset of a surface): the two offset ends of the
 *     segment starting at `index`;
 *   - paths (offset of an inner line): the new inner lines, straight;
 *   - previews: flattened paths to draw.
 */
export default function buildOffsetPlan({
  annotation,
  target,
  scope,
  signedDistance,
}) {
  const signed = Number(signedDistance);
  if (!annotation || !target || !Number.isFinite(signed)) {
    return refuse(OFFSET_REFUSALS.NO_GEOMETRY);
  }
  const distance = Math.abs(signed);
  if (distance < EPS) return refuse(OFFSET_REFUSALS.NO_GEOMETRY);

  const isSurface = annotation.type === "POLYGON";
  if (target.source === OFFSET_SOURCES.INNER) {
    return isSurface
      ? buildInnerLinePlan({ annotation, target, scope, signed, distance })
      : refuse(OFFSET_REFUSALS.NO_GEOMETRY);
  }
  const loops = getLoops(annotation);
  const loop = isSurface
    ? loops.find(
        (item) =>
          item.source === target.source &&
          (item.source !== OFFSET_SOURCES.CUT ||
            item.cutIndex === target.cutIndex)
      )
    : null;
  const ring = isSurface ? loop?.ring : annotation.points;
  const closed = isSurface || annotation.closeLine === true;
  const n = ring?.length ?? 0;
  if (n < 2 || (isSurface && !loop)) return refuse(OFFSET_REFUSALS.NO_GEOMETRY);
  const index = target.segmentIndex;
  if (!(index >= 0) || index >= (closed ? n : n - 1)) {
    return refuse(OFFSET_REFUSALS.NO_GEOMETRY);
  }
  const a = ring[index];
  const b = ring[(index + 1) % n];
  const onArc = isCircle(a) || isCircle(b);
  const isSegmentScope = scope === EDGE_SCOPE_MODES.SEGMENT;

  // standalone line

  if (!isSurface) {
    let points;
    let isClosed = false;
    if (!isSegmentScope) {
      points = offsetControlPolyline(ring, signed, closed);
      isClosed = closed;
    } else if (onArc) {
      // the S-C-S arc of the picked segment
      const mid = isCircle(a) ? index : (index + 1) % n;
      const at = (k) => ring[((k % n) + n) % n];
      points = offsetControlPolyline(
        [at(mid - 1), at(mid), at(mid + 1)],
        signed,
        false
      );
    } else {
      const normal = leftNormal(a, b);
      if (!normal) return refuse(OFFSET_REFUSALS.NO_GEOMETRY);
      points = [a, b].map((p) => ({
        x: p.x + normal.x * signed,
        y: p.y + normal.y * signed,
        type: "square",
      }));
    }
    if (points.length < 2) return refuse(OFFSET_REFUSALS.NO_GEOMETRY);
    return {
      kind: OFFSET_KINDS.NEW_POLYLINE,
      distance,
      towardMatter: null,
      polyline: { points, closed: isClosed },
      previews: [{ points: flatten(points, isClosed), closed: isClosed }],
    };
  }

  // surface

  const towardMatter = isTowardMatter(loop, signed);
  const kind = towardMatter
    ? OFFSET_KINDS.INNER_LINE
    : OFFSET_KINDS.CONTOUR_REPLACE;

  // one straight segment, ends sliding along its neighbors

  if (isSegmentScope && !onArc) {
    const normal = leftNormal(a, b);
    if (!normal) return refuse(OFFSET_REFUSALS.NO_GEOMETRY);
    const direction = { x: b.x - a.x, y: b.y - a.y };
    const shift = (p) => ({
      x: p.x + normal.x * signed,
      y: p.y + normal.y * signed,
    });
    const limit = SLIDE_LIMIT * distance;
    let a2 = slideEnd({
      corner: a,
      neighbor: ring[(index - 1 + n) % n],
      perpendicular: shift(a),
      direction,
      limit,
    });
    let b2 = slideEnd({
      corner: b,
      neighbor: ring[(index + 2) % n],
      perpendicular: shift(b),
      direction,
      limit,
    });
    // The two ends crossed (converging neighbors, offset too large).
    const along = (b2.x - a2.x) * direction.x + (b2.y - a2.y) * direction.y;
    if (along <= EPS) {
      if (towardMatter) return refuse(OFFSET_REFUSALS.TOO_LARGE);
      a2 = shift(a);
      b2 = shift(b);
    }
    return {
      kind,
      distance,
      towardMatter,
      segment: {
        source: loop.source,
        cutIndex: loop.cutIndex,
        index,
        a: a2,
        b: b2,
      },
      previews: [
        {
          points: towardMatter
            ? [a2, b2]
            : [a, a2, b2, b].map(({ x, y }) => ({ x, y })),
          closed: false,
        },
      ],
    };
  }

  // whole loops

  const targets =
    scope === EDGE_SCOPE_MODES.ANNOTATION
      ? loops.map((item) => ({
          loop: item,
          signed:
            item === loop
              ? signed
              : getLoopSigned(item, distance, towardMatter),
        }))
      : [{ loop, signed }];
  const offsets = [];
  for (const item of targets) {
    const offset = offsetControlPolyline(item.loop.ring, item.signed, true);
    if (!isRingOffsetValid(item.loop.ring, offset)) {
      return refuse(OFFSET_REFUSALS.TOO_LARGE);
    }
    offsets.push({
      source: item.loop.source,
      cutIndex: item.loop.cutIndex,
      ring: offset,
    });
  }
  return {
    kind,
    distance,
    towardMatter,
    loops: offsets,
    previews: offsets.map((item) => ({
      points: flatten(item.ring, true),
      closed: true,
    })),
  };
}
