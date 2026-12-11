// Pickable pieces of the lines of ONE annotation for the « Offset » command
// (2D editor), in the pixel frame of the resolved annotation, and the paths
// to highlight for an edge scope.
//
// A piece is a straight segment, or a whole S-C-S arc (flattened): what one
// click picks. Pure: node-testable, relative imports only.

import {
  circleFromThreePoints,
  expandArcsInPath,
} from "../../geometry/utils/arcSampling.js";
import { EDGE_SCOPE_MODES } from "../../meshPaint/constants/edgeScopeModes.js";

import { OFFSET_SOURCES } from "../constants/offsetConstants.js";

import getInnerLineChain, {
  getInnerLineSegments,
} from "./getInnerLineChain.js";

const ARC_SAMPLES = 8;

const isCircle = (p) => p?.type === "circle";
const xy = ({ x, y }) => ({ x, y });

// Rings of an annotation: [{source, cutIndex?, points, closed}].
export function getOffsetRings(annotation) {
  const points = annotation?.points ?? [];
  if (annotation?.type === "POLYGON") {
    const rings = [];
    if (points.length >= 3) {
      rings.push({ source: OFFSET_SOURCES.CONTOUR, points, closed: true });
    }
    (annotation.cuts ?? []).forEach((cut, cutIndex) => {
      if ((cut?.points?.length ?? 0) >= 3) {
        rings.push({
          source: OFFSET_SOURCES.CUT,
          cutIndex,
          points: cut.points,
          closed: true,
        });
      }
    });
    return rings;
  }
  if (annotation?.type === "POLYLINE" && points.length >= 2) {
    return [
      {
        source: OFFSET_SOURCES.LINE,
        points,
        closed: annotation.closeLine === true,
      },
    ];
  }
  return [];
}

// Circle of an S-C-S arc traveled a → mid → b ({center, r, isCenterOnLeft}),
// null when the three points are aligned.
function getPieceArc(a, mid, b) {
  const circle = circleFromThreePoints(a, mid, b);
  if (!circle || !Number.isFinite(circle.r) || !(circle.r > 0)) return null;
  const turn = (mid.x - a.x) * (b.y - mid.y) - (mid.y - a.y) * (b.x - mid.x);
  return { center: circle.center, r: circle.r, isCenterOnLeft: turn > 0 };
}

function getRingPieces(ring) {
  const { points, closed } = ring;
  const n = points.length;
  const at = (k) => points[((k % n) + n) % n];
  const total = closed ? n : n - 1;
  const pieces = [];
  let i = 0;
  let consumed = 0;
  while (consumed < total) {
    const isArc =
      (closed || i + 2 <= n - 1) &&
      !isCircle(at(i)) &&
      isCircle(at(i + 1)) &&
      !isCircle(at(i + 2));
    const span = isArc ? 2 : 1;
    const a = at(i);
    const b = at(i + span);
    pieces.push({
      source: ring.source,
      cutIndex: ring.cutIndex,
      segmentIndex: ((i % n) + n) % n,
      span,
      a: xy(a),
      b: xy(b),
      arc: isArc ? getPieceArc(a, at(i + 1), b) : null,
      path: isArc
        ? expandArcsInPath([a, at(i + 1), b], ARC_SAMPLES, false).map(xy)
        : [xy(a), xy(b)],
    });
    i += span;
    consumed += span;
  }
  return pieces;
}

/**
 * Contour / opening / line pieces first, then the inner lines of a surface.
 *
 * @returns {Array<{source, cutIndex?, segmentIndex: number, span: number,
 *   a: {x, y}, b: {x, y}, arc: object|null, path: Array<{x, y}>}>}
 *   segmentIndex: index of the start point in its ring; a → b: the chord;
 *   arc: the circle of an arc piece (see getSignedDistanceToPiece); path:
 *   the displayed polyline.
 */
export default function getOffsetPieces(annotation) {
  return [
    ...getOffsetRings(annotation).flatMap(getRingPieces),
    ...getInnerPieces(annotation),
  ];
}

// Inner lines of a surface (an offset toward its matter leaves some): each
// one is a piece — segmentIndex: its index in annotation.innerLines.
function getInnerPieces(annotation) {
  if (annotation?.type !== "POLYGON") return [];
  return getInnerLineSegments(annotation).map(({ index, a, b }) => ({
    source: OFFSET_SOURCES.INNER,
    segmentIndex: index,
    span: 1,
    a,
    b,
    path: [a, b],
  }));
}

function distanceToSegment(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  const t =
    len2 > 0
      ? Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2))
      : 0;
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
}

// Signed distance (left of travel positive, the convention of
// buildOffsetPlan) of a point to a piece: to the LINE of a straight piece, to
// the CIRCLE of an arc — the offset of an arc is concentric, so the offset
// line passes under the point.
export function getSignedDistanceToPiece(point, piece) {
  if (piece.arc) {
    const { center, r, isCenterOnLeft } = piece.arc;
    const radial = Math.hypot(point.x - center.x, point.y - center.y) - r;
    return isCenterOnLeft ? -radial : radial;
  }
  const dx = piece.b.x - piece.a.x;
  const dy = piece.b.y - piece.a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-9) return 0;
  return ((point.y - piece.a.y) * dx - (point.x - piece.a.x) * dy) / length;
}

// Nearest piece within `tolerance` of `point` ({piece, distance} | null).
export function pickOffsetPiece(pieces, point, tolerance) {
  let best = null;
  for (const piece of pieces) {
    for (let i = 1; i < piece.path.length; i++) {
      const distance = distanceToSegment(
        point,
        piece.path[i - 1],
        piece.path[i]
      );
      if (distance <= tolerance && (!best || distance < best.distance)) {
        best = { piece, distance };
      }
    }
  }
  return best;
}

// Paths covered by a click on `piece` with an edge scope.
export function getOffsetScopePaths(annotation, piece, scope) {
  if (scope === EDGE_SCOPE_MODES.SEGMENT) {
    return [{ points: piece.path, closed: false }];
  }
  if (piece.source === OFFSET_SOURCES.INNER) {
    const chain = getInnerLineChain(annotation, piece.segmentIndex);
    return chain
      ? [{ points: chain.points, closed: chain.closed }]
      : [{ points: piece.path, closed: false }];
  }
  const rings = getOffsetRings(annotation).filter(
    (ring) =>
      scope === EDGE_SCOPE_MODES.ANNOTATION ||
      (ring.source === piece.source && ring.cutIndex === piece.cutIndex)
  );
  return rings.map((ring) => ({
    points: expandArcsInPath(ring.points, ARC_SAMPLES, ring.closed).map(xy),
    closed: ring.closed,
  }));
}
