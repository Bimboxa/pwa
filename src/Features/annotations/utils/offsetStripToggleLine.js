// Parallel offset of the CONTROL points of a line for the POLYLINE <-> STRIP
// toggle (useToggleAnnotationStripType), in pixel space. Maps the points 1:1
// (same count, same order, same start point) so the per-segment flags can be
// re-keyed positionally, and keeps each point's `type`: an S-C-S arc
// (square → circle → square, the "circle" point ON the arc) is offset into the
// concentric arc instead of being flattened into two straight segments.
//
// Sign convention
// - open line: positive = LEFT of travel (normal (-ty, tx)), as offsetPolyline;
// - closed line: positive = OUTWARD, whatever the drawing direction — the
//   convention of the closed STRIP renderer (offsetPolygon in
//   getStripePolygons).
//
// Exactness: a "circle" point moves radially and a vertex shared by two
// primitives lands on the INTERSECTION of the two offset primitives (line /
// line, line / arc, arc / arc) — not on a bisector approximation — so the band
// stays put and POLYLINE → side A → side B → POLYLINE comes back to the start,
// including at a sharp corner between two arcs. offsetControlPolyline gives
// the estimate that picks the right intersection, and the fallback when there
// is none (tangent junction, line ends).
//
// Returns [{ x, y, type }] or null when the offset is degenerate (an inward
// offset larger than the ring or than an arc radius allows).
//
// Pure: node-testable, relative imports only.

import { expandArcsInPath } from "../../geometry/utils/arcSampling.js";
import offsetClosedRing from "../../geometry/utils/offsetClosedRing.js";
import offsetControlPolyline from "../../geometry/utils/offsetControlPolyline.js";

const EPS = 1e-9;
const ARC_SAMPLES = 8;

const isCircle = (p) => p?.type === "circle";
const typeOf = (p) => (isCircle(p) ? "circle" : "square");

// Same formula as offsetPolygon / offsetClosedRing: > 0 means "left of the
// path" is the outside.
function getSignedArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    area += (p2.x - p1.x) * (p2.y + p1.y);
  }
  return area / 2;
}

const cross = (a, b, c) =>
  (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);

// No straight edge collapsed or flipped, no arc collapsed or changed its
// bending side (offset beyond its centre).
function isOffsetValid(points, offset, closed) {
  const n = points.length;
  const edgeCount = closed ? n : n - 1;
  for (let i = 0; i < edgeCount; i++) {
    const j = (i + 1) % n;
    if (isCircle(points[j]) && !isCircle(points[i])) {
      const k = (i + 2) % n;
      if (!closed && i + 2 > n - 1) continue;
      const before = cross(points[i], points[j], points[k]);
      const after = cross(offset[i], offset[j], offset[k]);
      if (Math.abs(before) > EPS && before > 0 !== after > 0) return false;
      continue;
    }
    if (isCircle(points[i]) || isCircle(points[j])) continue;
    const dx = points[j].x - points[i].x;
    const dy = points[j].y - points[i].y;
    if (Math.hypot(dx, dy) < EPS) continue;
    const dot =
      dx * (offset[j].x - offset[i].x) + dy * (offset[j].y - offset[i].y);
    if (dot <= EPS) return false;
  }
  return true;
}

const unit = (x, y) => {
  const l = Math.hypot(x, y);
  return l < EPS ? null : { x: x / l, y: y / l };
};

// Circumcenter of (a, b, c); null when (near-)collinear.
function circumcenter(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < EPS) return null;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  return {
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d,
  };
}

// The primitives of the control line, already offset by `signed` (left of
// travel positive): LINE { p, u } or ARC { center, radius }. Same walk as
// computeControlPolylineNormals. Returns { inPrim, outPrim, midPrim } per
// vertex, or null when an arc collapses (offset beyond its centre).
function getOffsetPrimitives(points, signed, closed) {
  const n = points.length;
  const idx = (k) => ((k % n) + n) % n;
  const at = (k) => points[idx(k)];
  const inPrim = new Array(n).fill(null);
  const outPrim = new Array(n).fill(null);
  const midPrim = new Array(n).fill(null);

  let i = 0;
  let consumed = 0;
  const total = closed ? n : n - 1;
  while (consumed < total) {
    const isArc =
      (closed || i + 2 <= n - 1) &&
      !isCircle(at(i)) &&
      isCircle(at(i + 1)) &&
      !isCircle(at(i + 2));
    const center = isArc ? circumcenter(at(i), at(i + 1), at(i + 2)) : null;

    if (center) {
      const A = at(i);
      const M = at(i + 1);
      const B = at(i + 2);
      const radius = Math.hypot(M.x - center.x, M.y - center.y);
      // left of travel at the apex: away from the centre or toward it
      const t = unit(B.x - A.x, B.y - A.y);
      const leftIsOutward =
        t && -t.y * (M.x - center.x) + t.x * (M.y - center.y) > 0;
      const newRadius = radius + (leftIsOutward ? signed : -signed);
      if (newRadius <= EPS) return null;
      const prim = { kind: "ARC", center, radius, newRadius };
      outPrim[idx(i)] = prim;
      midPrim[idx(i + 1)] = prim;
      inPrim[idx(i + 2)] = prim;
      i += 2;
      consumed += 2;
    } else {
      const A = at(i);
      const B = at(i + 1);
      const u = unit(B.x - A.x, B.y - A.y);
      if (u) {
        const prim = {
          kind: "LINE",
          p: { x: A.x - u.y * signed, y: A.y + u.x * signed },
          u,
        };
        outPrim[idx(i)] = prim;
        inPrim[idx(i + 1)] = prim;
      }
      i += 1;
      consumed += 1;
    }
  }
  return { inPrim, outPrim, midPrim };
}

function intersectLineLine(a, b) {
  const det = a.u.x * b.u.y - a.u.y * b.u.x;
  if (Math.abs(det) < 1e-9) return [];
  const t = ((b.p.x - a.p.x) * b.u.y - (b.p.y - a.p.y) * b.u.x) / det;
  return [{ x: a.p.x + a.u.x * t, y: a.p.y + a.u.y * t }];
}

function intersectLineArc(line, arc) {
  const fx = line.p.x - arc.center.x;
  const fy = line.p.y - arc.center.y;
  const b = fx * line.u.x + fy * line.u.y;
  const c = fx * fx + fy * fy - arc.newRadius * arc.newRadius;
  let disc = b * b - c;
  // tangent junction: numerically just below zero
  if (disc < 0 && disc > -1e-6 * arc.newRadius * arc.newRadius) disc = 0;
  if (disc < 0) return [];
  const root = Math.sqrt(disc);
  return [-b - root, -b + root].map((t) => ({
    x: line.p.x + line.u.x * t,
    y: line.p.y + line.u.y * t,
  }));
}

function intersectArcArc(a, b) {
  const dx = b.center.x - a.center.x;
  const dy = b.center.y - a.center.y;
  const d = Math.hypot(dx, dy);
  if (d < EPS) return [];
  const along = (a.newRadius ** 2 - b.newRadius ** 2 + d * d) / (2 * d);
  let h2 = a.newRadius ** 2 - along * along;
  if (h2 < 0 && h2 > -1e-6 * a.newRadius * a.newRadius) h2 = 0;
  if (h2 < 0) return [];
  const h = Math.sqrt(h2);
  const mx = a.center.x + (dx * along) / d;
  const my = a.center.y + (dy * along) / d;
  return [
    { x: mx - (dy * h) / d, y: my + (dx * h) / d },
    { x: mx + (dy * h) / d, y: my - (dx * h) / d },
  ];
}

function intersectPrimitives(a, b) {
  if (a.kind === "LINE" && b.kind === "LINE") return intersectLineLine(a, b);
  if (a.kind === "LINE") return intersectLineArc(a, b);
  if (b.kind === "LINE") return intersectLineArc(b, a);
  return intersectArcArc(a, b);
}

function nearest(candidates, target) {
  let best = null;
  let bestDist = Infinity;
  for (const p of candidates) {
    const d = Math.hypot(p.x - target.x, p.y - target.y);
    if (d < bestDist) {
      best = p;
      bestDist = d;
    }
  }
  return best;
}

function distanceToPrimitive(point, prim) {
  if (prim.kind === "LINE") {
    return Math.abs(
      (point.x - prim.p.x) * prim.u.y - (point.y - prim.p.y) * prim.u.x
    );
  }
  return Math.abs(
    Math.hypot(point.x - prim.center.x, point.y - prim.center.y) -
      prim.newRadius
  );
}

// Exact offset of a control line holding at least one arc; null when two
// consecutive offset primitives no longer meet.
function offsetControlLineExact(points, signed, closed) {
  const prims = getOffsetPrimitives(points, signed, closed);
  if (!prims) return null;
  const estimate = offsetControlPolyline(points, signed, closed);

  return points.map((p, k) => {
    const type = typeOf(p);
    const mid = prims.midPrim[k];
    if (mid) {
      const scale = mid.newRadius / mid.radius;
      return {
        x: mid.center.x + (p.x - mid.center.x) * scale,
        y: mid.center.y + (p.y - mid.center.y) * scale,
        type,
      };
    }
    const a = prims.inPrim[k];
    const b = prims.outPrim[k];
    if (!a || !b || a === b) return { ...estimate[k], type };
    const hit = nearest(intersectPrimitives(a, b), estimate[k]);
    if (hit) return { x: hit.x, y: hit.y, type };
    // No intersection: fine on a tangent junction (the estimate sits on both
    // offset primitives), degenerate otherwise (the two no longer meet).
    const tolerance = 1e-3 * Math.abs(signed) + 1e-6;
    const fits =
      distanceToPrimitive(estimate[k], a) < tolerance &&
      distanceToPrimitive(estimate[k], b) < tolerance;
    return fits ? { ...estimate[k], type } : null;
  });
}

export default function offsetStripToggleLine(
  points,
  distance,
  closed = false
) {
  const n = points?.length ?? 0;
  if (n < (closed ? 3 : 2)) return null;

  const hasArc = points.some(isCircle);

  // Straight closed ring: the exact miter offset, unchanged.
  if (closed && !hasArc) {
    const ring = offsetClosedRing(points, distance);
    return ring ? ring.map((p) => ({ x: p.x, y: p.y, type: "square" })) : null;
  }

  let signed = distance;
  if (closed) {
    // Orientation read on the flattened ring (the arcs count in the area).
    const flat = expandArcsInPath(points, ARC_SAMPLES, true);
    const area = getSignedArea(flat);
    if (Math.abs(area) < EPS) return null;
    signed = area > 0 ? distance : -distance;
  }

  const offset = hasArc
    ? offsetControlLineExact(points, signed, closed)
    : offsetControlPolyline(points, signed, closed).map((p) => ({
        x: p.x,
        y: p.y,
        type: "square",
      }));
  if (!offset || offset.length !== n || offset.includes(null)) return null;
  if (offset.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
    return null;
  }

  // Open straight lines keep the historical behavior (no validity check).
  if (!closed && !hasArc) return offset;

  if (closed) {
    const before = getSignedArea(expandArcsInPath(points, ARC_SAMPLES, true));
    const after = getSignedArea(expandArcsInPath(offset, ARC_SAMPLES, true));
    if (Math.abs(after) < EPS || before > 0 !== after > 0) return null;
  }
  return isOffsetValid(points, offset, closed) ? offset : null;
}
