// « Ligne auto » (AUTO_LINE command) — pure geometry.
//
// Reads the walls drawn by the vectors of a base map: a wall is a pair of
// PARALLEL vector lines whose distance lies within [minThicknessCm,
// maxThicknessCm]. Returns the lines to create, already joined:
//
//   0. Arcs — the runs of short segments drawing a circular arc are read
//      first (utils/findVectorArcs.js, code of « Détecter les arcs ») and
//      leave the straight segments. Two CONCENTRIC arcs whose radii differ
//      by a wall thickness give a curved piece, over the angle they share.
//   1. Pairing — every vector segment is compared with the parallel segments
//      around it. Where two of them face each other, the facing length gives
//      a wall PIECE (its thickness = their distance). A third parallel line
//      lying between the two cuts the piece (layered walls give one piece per
//      layer, never one piece across the layers). Pieces shorter than their
//      thickness are dropped, and so are the pieces of a regular pattern (a
//      line with the same spacing on both sides: stair treads, tiling,
//      hatching).
//   2. Thicknesses within 1 cm of a more common one are snapped onto it, so
//      that « same thickness » survives the rounding of the drawing.
//   3. Mask — pieces are taken longest first; the part of a piece lying on a
//      visible annotation (`maskAnnotations`) or on an already taken piece is
//      removed.
//   4. Joining, with the rules of « Joindre »
//      (annotations/utils/computeJoinAnnotationEnds.js): collinear pieces of
//      the same thickness are merged first (the mouth of a T junction), then
//      the corners (merged into one polyline when the thicknesses match,
//      joined otherwise), then the T junctions (the end enters the host).
//
// A curved piece is carried as a finely chorded path through the mask and
// the joining, then turned back into arcs (square → circle → square points)
// by the same code.
//
// `lineType` "STRIP": the path of a line runs on ONE of the two vector lines
// (the longer one, or the face of the wall it is chained to) and
// `stripOrientation` points to the other. "POLYLINE":
// the path runs on the axis of the wall. Both carry the thickness in cm.
//
// Everything is in pixels of the 2D editor; `segments` is a flat array
// [ax, ay, bx, by, …]. With `rect` ({ x, y, width, height }), only the
// segments crossing it are read. No alias imports: unit tested with
// `node --test`.

import {
  getEligibleWalls,
  getMergeJunction,
  getWallEnds,
  joinCorner,
  joinT,
  JOIN_OVERLAP_M,
  JOIN_MERGE_COLLINEAR_TOL_M,
} from "../../annotations/utils/computeJoinAnnotationEnds.js";
import { expandArcsInPath } from "../../geometry/utils/arcSampling.js";
import fitArcSplineThroughPolyline from "../../geometry/utils/fitArcSplineThroughPolyline.js";

import findVectorArcs from "./findVectorArcs.js";

export const AUTO_LINE_DEFAULT_MIN_CM = 7;
export const AUTO_LINE_DEFAULT_MAX_CM = 30;

// Two segments are parallel below this |sin(angle)| (3°)…
const PARALLEL_SIN = 0.0524;
// …and their distance may not vary by more than this share of itself (or
// 1.5 px) along the facing length.
const DIVERGENCE_RATIO = 0.1;
const DIVERGENCE_MIN_PX = 1.5;
// A third line cuts a piece when it lies further than this share of the
// thickness from both sides.
const BETWEEN_MARGIN_RATIO = 0.15;
// Regular pattern: same spacing (within 5 %) on both sides of a line, over
// half of the shorter piece.
const PATTERN_SPACING_RATIO = 0.05;
const PATTERN_OVERLAP_RATIO = 0.5;
// Thicknesses are measured by steps of 0.5 cm and snapped within 1 cm.
const THICKNESS_STEP_CM = 0.5;
const THICKNESS_SNAP_CM = 1;
// Same threshold as « Joindre »: below it two ends are parallel.
const JOIN_PARALLEL_SIN = 0.05;
// Template id shared by the walls held in memory: the merge rule of
// « Joindre » only merges walls of the same template.
const MEMORY_TEMPLATE_ID = "AUTO_LINE";
// Chords per arc of the annotations of the mask.
const MASK_ARC_SAMPLES = 16;
// Two arcs are concentric when their centres are closer than this share of
// the wall thickness (or 1.5 px).
const CONCENTRIC_RATIO = 0.15;
const CONCENTRIC_MIN_PX = 1.5;
// A curved piece is chorded so that no chord leaves the arc by more than
// this (px), with at least 4 chords.
const CHORD_SAGITTA_PX = 0.2;
const TWO_PI = Math.PI * 2;

// helpers

const cross = (ux, uy, vx, vy) => ux * vy - uy * vx;
const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

function createStampGrid(cellSize) {
  const cells = new Map();
  const key = (c, r) => c * 73856093 + r * 19349663;
  return {
    cellSize,
    add(c, r, value) {
      const k = key(c, r);
      const list = cells.get(k);
      if (!list) cells.set(k, [value]);
      else if (list[list.length - 1] !== value) list.push(value);
    },
    get: (c, r) => cells.get(key(c, r)),
  };
}

// Subtracts [from, to] from the sorted, disjoint `intervals`.
function subtractInterval(intervals, from, to) {
  const out = [];
  for (const [a, b] of intervals) {
    if (to <= a || from >= b) out.push([a, b]);
    else {
      if (from > a) out.push([a, from]);
      if (to < b) out.push([to, b]);
    }
  }
  return out;
}

function isPointInRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (
      a.y > y !== b.y > y &&
      x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

// Shapes ({ ring, holes? }) answering « is this point covered? ».
function createCoverage(cellSize) {
  const grid = createStampGrid(cellSize);
  const shapes = [];
  return {
    add(ring, holes = null) {
      if (!ring || ring.length < 3) return;
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const p of ring) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      if (!Number.isFinite(minX + minY + maxX + maxY)) return;
      const id = shapes.push({ ring, holes }) - 1;
      const c1 = Math.floor(maxX / cellSize);
      const r1 = Math.floor(maxY / cellSize);
      for (let c = Math.floor(minX / cellSize); c <= c1; c++)
        for (let r = Math.floor(minY / cellSize); r <= r1; r++)
          grid.add(c, r, id);
    },
    has(x, y) {
      const list = grid.get(Math.floor(x / cellSize), Math.floor(y / cellSize));
      if (!list) return false;
      for (const id of list) {
        const { ring, holes } = shapes[id];
        if (!isPointInRing(ring, x, y)) continue;
        if (holes?.some((hole) => isPointInRing(hole, x, y))) continue;
        return true;
      }
      return false;
    },
  };
}

// Footprint of the annotations that mask the detection: the band of the
// walls (STRIP, POLYLINE with a width in cm) and the filled surfaces.
function addMaskAnnotations(coverage, annotations, meterByPx) {
  const isPoint = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
  for (const a of annotations || []) {
    const isSurface = a?.type === "POLYGON" || a?.type === "RECTANGLE";
    // Arcs (square → circle → square) are read as chords.
    const points = expandArcsInPath(
      (a?.points || []).filter(isPoint),
      MASK_ARC_SAMPLES,
      isSurface || Boolean(a?.closeLine)
    );
    if (isSurface) {
      const holes = (a.cuts || [])
        .map((cut) => (cut?.points || []).filter(isPoint))
        .filter((hole) => hole.length >= 3);
      coverage.add(points, holes);
      continue;
    }
    if (a?.type !== "STRIP" && a?.type !== "POLYLINE") continue;
    if (a.strokeWidthUnit !== "CM" || points.length < 2) continue;
    const w = (Number(a.strokeWidth) * 0.01) / meterByPx;
    if (!(w > 0)) continue;
    let lo = -w / 2;
    let hi = w / 2;
    const closed = Boolean(a.closeLine) && points.length >= 3;
    if (a.type === "STRIP") {
      let d = w * ((a.stripOrientation ?? 1) < 0 ? -1 : 1);
      // The band of a CLOSED strip is read from its ring: a positive
      // orientation goes out of the ring, whatever the way it is drawn
      // (geometry/utils/offsetPolygon). The left normal points out of a ring
      // of positive area.
      if (closed) {
        let area = 0;
        for (let k = 0; k < points.length; k++) {
          const p = points[k];
          const q = points[(k + 1) % points.length];
          area += (q.x - p.x) * (q.y + p.y);
        }
        if (area < 0) d = -d;
      }
      lo = Math.min(0, d);
      hi = Math.max(0, d);
    }
    const count = closed ? points.length : points.length - 1;
    for (let k = 0; k < count; k++) {
      const p = points[k];
      const q = points[(k + 1) % points.length];
      const len = dist(p, q);
      if (len < 1e-9) continue;
      const dx = (q.x - p.x) / len;
      const dy = (q.y - p.y) / len;
      // The band is stretched over the corners of the path (not past its
      // free ends).
      const before = closed || k > 0 ? w : 0;
      const after = closed || k < count - 1 ? w : 0;
      const ax = p.x - dx * before;
      const ay = p.y - dy * before;
      const bx = q.x + dx * after;
      const by = q.y + dy * after;
      coverage.add([
        { x: ax - dy * lo, y: ay + dx * lo },
        { x: bx - dy * lo, y: by + dx * lo },
        { x: bx - dy * hi, y: by + dx * hi },
        { x: ax - dy * hi, y: ay + dx * hi },
      ]);
    }
  }
}

// ---------------------------------------------------------------------------
// 1. pairing
// ---------------------------------------------------------------------------

function readSegments(flat, minLength) {
  const segments = [];
  for (let i = 0; i + 3 < flat.length; i += 4) {
    const ax = flat[i];
    const ay = flat[i + 1];
    const bx = flat[i + 2];
    const by = flat[i + 3];
    const len = Math.hypot(bx - ax, by - ay);
    // A piece is at least as long as it is thick: shorter segments give none.
    if (!(len >= minLength)) continue;
    segments.push({
      ax,
      ay,
      bx,
      by,
      len,
      dx: (bx - ax) / len,
      dy: (by - ay) / len,
    });
  }
  return segments;
}

// Position of segment `s` in the frame of segment `ref`: abscissa `t` along
// ref and signed offset `o` along its left normal, for both ends (sorted by
// t). Null when the two are not parallel.
function projectOn(ref, s) {
  if (Math.abs(cross(ref.dx, ref.dy, s.dx, s.dy)) > PARALLEL_SIN) return null;
  const t0 = (s.ax - ref.ax) * ref.dx + (s.ay - ref.ay) * ref.dy;
  const t1 = (s.bx - ref.ax) * ref.dx + (s.by - ref.ay) * ref.dy;
  const o0 = cross(ref.dx, ref.dy, s.ax - ref.ax, s.ay - ref.ay);
  const o1 = cross(ref.dx, ref.dy, s.bx - ref.ax, s.by - ref.ay);
  return t0 <= t1 ? { t0, t1, o0, o1 } : { t0: t1, t1: t0, o0: o1, o1: o0 };
}

const offsetAt = (proj, t) =>
  proj.t1 - proj.t0 < 1e-9
    ? proj.o0
    : proj.o0 + ((t - proj.t0) / (proj.t1 - proj.t0)) * (proj.o1 - proj.o0);

// `onReject` (diagnostic, explainAutoLinesAt): called with each facing pair
// that gives no piece, and why. `minLengthRatio`: a piece is at least this
// share of its thickness long.
function findPieces(
  segments,
  minPx,
  maxPx,
  tolPx,
  onReject = null,
  minLengthRatio = 1
) {
  const cellSize = Math.max(maxPx + tolPx, 4);
  const grid = createStampGrid(cellSize);
  const forEachCell = (s, visit) => {
    const steps = Math.max(1, Math.ceil(s.len / (cellSize / 2)));
    for (let k = 0; k <= steps; k++) {
      const x = s.ax + ((s.bx - s.ax) * k) / steps;
      const y = s.ay + ((s.by - s.ay) * k) / steps;
      visit(Math.floor(x / cellSize), Math.floor(y / cellSize));
    }
  };
  segments.forEach((s, i) => forEachCell(s, (c, r) => grid.add(c, r, i)));

  const stamps = new Uint32Array(segments.length);
  const pieces = [];
  for (let i = 0; i < segments.length; i++) {
    const ref = segments[i];
    // Parallel segments around `ref`, in its frame.
    const around = [];
    const stamp = i + 1;
    stamps[i] = stamp;
    forEachCell(ref, (c, r) => {
      for (let dc = -1; dc <= 1; dc++)
        for (let dr = -1; dr <= 1; dr++) {
          const list = grid.get(c + dc, r + dr);
          if (!list) continue;
          for (const j of list) {
            if (stamps[j] === stamp) continue;
            stamps[j] = stamp;
            const proj = projectOn(ref, segments[j]);
            if (proj && proj.t1 > 0 && proj.t0 < ref.len)
              around.push({ j, proj });
          }
        }
    });

    for (const { j, proj } of around) {
      // Each pair is read once, from its longer segment.
      const other = segments[j];
      if (other.len > ref.len || (other.len === ref.len && j < i)) continue;
      const t0 = Math.max(0, proj.t0);
      const t1 = Math.min(ref.len, proj.t1);
      const o0 = offsetAt(proj, t0);
      const o1 = offsetAt(proj, t1);
      const thickness = Math.abs(o0 + o1) / 2;
      const reject = (reason) =>
        onReject?.({ reason, ref, proj, thickness, t0, t1 });
      if (t1 - t0 < minPx) {
        reject("SHORT");
        continue;
      }
      if (o0 * o1 <= 0) continue;
      if (thickness < minPx - tolPx || thickness > maxPx + tolPx) {
        reject("THICKNESS");
        continue;
      }
      if (
        Math.abs(o0 - o1) >
        Math.max(DIVERGENCE_MIN_PX, DIVERGENCE_RATIO * thickness)
      ) {
        reject("DIVERGENT");
        continue;
      }
      const side = o0 > 0 ? 1 : -1;

      // A parallel line between the two cuts the piece.
      const margin = BETWEEN_MARGIN_RATIO * thickness;
      let intervals = [[t0, t1]];
      for (const between of around) {
        if (between.j === j) continue;
        const p = between.proj;
        const from = Math.max(t0, p.t0);
        const to = Math.min(t1, p.t1);
        if (to <= from) continue;
        const o = (side * (offsetAt(p, from) + offsetAt(p, to))) / 2;
        if (o < margin || o > thickness - margin) continue;
        intervals = subtractInterval(intervals, from, to);
        if (intervals.length === 0) break;
      }

      let pushed = false;
      for (const [from, to] of intervals) {
        if (to - from < Math.max(thickness * minLengthRatio, minPx)) continue;
        pieces.push({ i, j, ref, proj, side, thickness, t0: from, t1: to });
        pushed = true;
      }
      if (!pushed)
        reject(
          intervals.length === 1 &&
            intervals[0][0] === t0 &&
            intervals[0][1] === t1
            ? "SHORT"
            : "BETWEEN"
        );
    }
  }
  return pieces;
}

// A line carrying the same spacing on both sides belongs to a regular
// pattern, not to a wall: both pieces are dropped.
function dropPatternPieces(pieces, segments) {
  const bySegment = new Map();
  const add = (index, entry) => {
    const list = bySegment.get(index);
    if (list) list.push(entry);
    else bySegment.set(index, [entry]);
  };
  pieces.forEach((piece, k) => {
    // In the frame of the long segment the piece lies on `side`, over
    // [t0, t1]; the short segment sees it on its other face.
    add(piece.i, { k, side: piece.side, t0: piece.t0, t1: piece.t1 });
    const ref = segments[piece.i];
    const other = segments[piece.j];
    const sameWay = ref.dx * other.dx + ref.dy * other.dy > 0;
    const origin = (other.ax - ref.ax) * ref.dx + (other.ay - ref.ay) * ref.dy;
    const u0 = sameWay ? piece.t0 - origin : origin - piece.t0;
    const u1 = sameWay ? piece.t1 - origin : origin - piece.t1;
    add(piece.j, {
      k,
      side: sameWay ? -piece.side : piece.side,
      t0: Math.min(u0, u1),
      t1: Math.max(u0, u1),
    });
  });

  const dropped = new Set();
  for (const entries of bySegment.values()) {
    for (const p of entries) {
      if (p.side < 0) continue;
      for (const q of entries) {
        if (q.side > 0) continue;
        const a = pieces[p.k].thickness;
        const b = pieces[q.k].thickness;
        if (Math.abs(a - b) > PATTERN_SPACING_RATIO * Math.max(a, b)) continue;
        const overlap = Math.min(p.t1, q.t1) - Math.max(p.t0, q.t0);
        const shorter = Math.min(p.t1 - p.t0, q.t1 - q.t0);
        if (overlap < PATTERN_OVERLAP_RATIO * shorter) continue;
        dropped.add(p.k);
        dropped.add(q.k);
      }
    }
  }
  return pieces.filter((_, k) => !dropped.has(k));
}

// Curved pieces: two concentric arcs whose radii differ by a wall thickness,
// over the angle they share. `t` is the angle (rad, growing along the arc).
function findArcPieces(arcs, minPx, maxPx, tolPx) {
  const norm = (a) => ((a % TWO_PI) + TWO_PI) % TWO_PI;
  // Interval(s) of `arc` in the angular frame of `outer` ([0, outer.span]).
  const getShared = (outer, arc) => {
    const start = norm(arc.a0 - outer.a0);
    const shared = [];
    for (const from of [start, start - TWO_PI]) {
      const u0 = Math.max(0, from);
      const u1 = Math.min(outer.span, from + arc.span);
      if (u1 > u0) shared.push([u0, u1]);
    }
    return shared;
  };
  const pieces = [];
  arcs.forEach((outer, i) => {
    arcs.forEach((inner, j) => {
      if (i === j || inner.r > outer.r || (inner.r === outer.r && j < i))
        return;
      const thickness = outer.r - inner.r;
      if (thickness < minPx - tolPx || thickness > maxPx + tolPx) return;
      const maxOffset = Math.max(
        CONCENTRIC_MIN_PX,
        CONCENTRIC_RATIO * thickness
      );
      const isConcentric = (arc) =>
        Math.hypot(arc.cx - outer.cx, arc.cy - outer.cy) <= maxOffset;
      if (!isConcentric(inner)) return;
      // A concentric arc between the two cuts the piece.
      const margin = BETWEEN_MARGIN_RATIO * thickness;
      let intervals = getShared(outer, inner);
      arcs.forEach((between, k) => {
        if (k === i || k === j || !isConcentric(between)) return;
        if (between.r < inner.r + margin || between.r > outer.r - margin)
          return;
        for (const [from, to] of getShared(outer, between))
          intervals = subtractInterval(intervals, from, to);
      });
      const radius = (outer.r + inner.r) / 2;
      for (const [u0, u1] of intervals) {
        if ((u1 - u0) * radius < Math.max(thickness, minPx)) continue;
        pieces.push({
          arc: { cx: outer.cx, cy: outer.cy, rOut: outer.r, rIn: inner.r },
          thickness,
          t0: outer.a0 + u0,
          t1: outer.a0 + u1,
        });
      }
    });
  });
  return pieces;
}

// Geometry shared by the straight and the curved pieces.
const getPieceLength = (piece, t0 = piece.t0, t1 = piece.t1) =>
  piece.arc ? (t1 - t0) * ((piece.arc.rOut + piece.arc.rIn) / 2) : t1 - t0;

const getArcPoint = (arc, radius, t) => ({
  x: arc.cx + radius * Math.cos(t),
  y: arc.cy + radius * Math.sin(t),
});

// Points of the arc of `radius` from angle t0 to t1, chorded finely.
function getArcPath(arc, radius, t0, t1) {
  const step = Math.min(
    0.2,
    2 * Math.sqrt((2 * CHORD_SAGITTA_PX) / Math.max(radius, 1))
  );
  const count = Math.max(4, Math.ceil((t1 - t0) / step));
  const points = [];
  for (let k = 0; k <= count; k++)
    points.push(getArcPoint(arc, radius, t0 + ((t1 - t0) * k) / count));
  return points;
}

// ---------------------------------------------------------------------------
// 2. thicknesses
// ---------------------------------------------------------------------------

// Thickness (cm) of every piece, snapped onto the most common thickness (by
// cumulated length) within THICKNESS_SNAP_CM.
function snapThicknesses(pieces, meterByPx) {
  const toStep = (piece) =>
    Math.max(
      1,
      Math.round((piece.thickness * meterByPx * 100) / THICKNESS_STEP_CM)
    );
  const weights = new Map();
  for (const piece of pieces) {
    const step = toStep(piece);
    weights.set(step, (weights.get(step) || 0) + getPieceLength(piece));
  }
  const reach = THICKNESS_SNAP_CM / THICKNESS_STEP_CM;
  const centers = [];
  const snapped = new Map();
  const steps = [...weights.keys()].sort(
    (a, b) => weights.get(b) - weights.get(a) || a - b
  );
  for (const step of steps) {
    let best = null;
    for (const center of centers)
      if (
        Math.abs(center - step) <= reach &&
        (best === null || Math.abs(center - step) < Math.abs(best - step))
      )
        best = center;
    if (best === null) centers.push(step);
    snapped.set(step, best ?? step);
  }
  for (const piece of pieces)
    piece.thicknessCm = snapped.get(toStep(piece)) * THICKNESS_STEP_CM;
}

// ---------------------------------------------------------------------------
// 3. mask
// ---------------------------------------------------------------------------

const pointOnAxis = (piece, t) => {
  if (piece.arc)
    return getArcPoint(piece.arc, (piece.arc.rOut + piece.arc.rIn) / 2, t);
  const { ref } = piece;
  const o = offsetAt(piece.proj, t) / 2;
  return {
    x: ref.ax + ref.dx * t - ref.dy * o,
    y: ref.ay + ref.dy * t + ref.dx * o,
  };
};

// Footprint of a piece between t0 and t1.
function getPieceFootprint(piece, t0, t1) {
  if (piece.arc)
    return [
      ...getArcPath(piece.arc, piece.arc.rOut, t0, t1),
      ...getArcPath(piece.arc, piece.arc.rIn, t0, t1).reverse(),
    ];
  const { ref } = piece;
  const lo = offsetAt(piece.proj, t0);
  const hi = offsetAt(piece.proj, t1);
  return [
    { x: ref.ax + ref.dx * t0, y: ref.ay + ref.dy * t0 },
    { x: ref.ax + ref.dx * t1, y: ref.ay + ref.dy * t1 },
    {
      x: ref.ax + ref.dx * t1 - ref.dy * hi,
      y: ref.ay + ref.dy * t1 + ref.dx * hi,
    },
    {
      x: ref.ax + ref.dx * t0 - ref.dy * lo,
      y: ref.ay + ref.dy * t0 + ref.dx * lo,
    },
  ];
}

// The pieces, longest first, cut by what already covers the plan. Returns
// the kept parts: { piece, t0, t1 }. `minLengthRatio`: as in findPieces.
function clipPieces(pieces, coverage, minPx, minLengthRatio = 1) {
  const parts = [];
  const sorted = pieces
    .map((piece, order) => ({ piece, order, length: getPieceLength(piece) }))
    .sort((p, q) => q.length - p.length || p.order - q.order);
  for (const { piece, length } of sorted) {
    const count = Math.max(
      4,
      Math.ceil(length / Math.max(1, piece.thickness / 4))
    );
    const step = (piece.t1 - piece.t0) / count;
    const minLength = Math.max(piece.thickness * minLengthRatio, minPx);
    const kept = [];
    let runStart = -1;
    for (let k = 0; k <= count; k++) {
      let covered = true;
      if (k < count) {
        const p = pointOnAxis(piece, piece.t0 + (k + 0.5) * step);
        covered = coverage.has(p.x, p.y);
      }
      if (!covered && runStart < 0) runStart = k;
      if (covered && runStart >= 0) {
        const from = piece.t0 + runStart * step;
        const to = piece.t0 + k * step;
        if (getPieceLength(piece, from, to) >= minLength - 1e-6)
          kept.push([from, to]);
        runStart = -1;
      }
    }
    for (const [t0, t1] of kept) {
      parts.push({ piece, t0, t1 });
      coverage.add(getPieceFootprint(piece, t0, t1));
    }
  }
  return parts;
}

// ---------------------------------------------------------------------------
// 4. joining
// ---------------------------------------------------------------------------

function createWalls(parts, lineType) {
  let pointCount = 0;
  const point = (p) => ({ id: `p${pointCount++}`, x: p.x, y: p.y });
  return parts.map(({ piece, t0, t1 }, k) => {
    const base = {
      id: `w${k}`,
      annotationTemplateId: MEMORY_TEMPLATE_ID,
      strokeWidth: piece.thicknessCm,
      strokeWidthUnit: "CM",
      type: lineType,
    };
    // `piece.flipFace` (« Contour auto »): the path of a band runs on the
    // other face of the wall — the inner arc, the line facing `ref`.
    const flipFace = Boolean(piece.flipFace);
    if (piece.arc) {
      // Band: the path runs on the outer arc with growing angles, its left
      // normal points to the centre.
      const radius =
        lineType === "STRIP"
          ? flipFace
            ? piece.arc.rIn
            : piece.arc.rOut
          : (piece.arc.rOut + piece.arc.rIn) / 2;
      return {
        ...base,
        hasArc: true,
        ...(lineType === "STRIP" && { stripOrientation: flipFace ? -1 : 1 }),
        points: getArcPath(piece.arc, radius, t0, t1).map(point),
      };
    }
    const { ref } = piece;
    if (lineType === "STRIP") {
      const onFace = (t) => {
        const o = flipFace ? offsetAt(piece.proj, t) : 0;
        return point({
          x: ref.ax + ref.dx * t - ref.dy * o,
          y: ref.ay + ref.dy * t + ref.dx * o,
        });
      };
      return {
        ...base,
        stripOrientation: flipFace ? -piece.side : piece.side,
        points: [onFace(t0), onFace(t1)],
      };
    }
    return {
      ...base,
      points: [point(pointOnAxis(piece, t0)), point(pointOnAxis(piece, t1))],
    };
  });
}

const widthPx = (wall, meterByPx) =>
  (Number(wall.strokeWidth) * 0.01) / meterByPx;

// A STRIP moved onto the other face of its band: its path is offset by the
// thickness (mitred at the vertices) and its orientation is inverted, so the
// band stays where it is.
function flipStrip(wall, meterByPx) {
  const { points } = wall;
  const so = (wall.stripOrientation ?? 1) < 0 ? -1 : 1;
  const w = widthPx(wall, meterByPx) * so;
  // Offset line of each segment: a point and its direction.
  const lines = [];
  for (let k = 0; k < points.length - 1; k++) {
    const p = points[k];
    const q = points[k + 1];
    const len = dist(p, q);
    if (len < 1e-9) return null;
    const dx = (q.x - p.x) / len;
    const dy = (q.y - p.y) / len;
    lines.push({ x: p.x - dy * w, y: p.y + dx * w, dx, dy, len });
  }
  if (lines.length === 0) return null;
  const flipped = points.map((point, k) => {
    const before = lines[k - 1];
    const after = lines[k];
    if (!before) return { ...point, x: after.x, y: after.y };
    const endOfBefore = {
      x: before.x + before.dx * before.len,
      y: before.y + before.dy * before.len,
    };
    if (!after) return { ...point, ...endOfBefore };
    const den = cross(before.dx, before.dy, after.dx, after.dy);
    if (Math.abs(den) < 1e-6) return { ...point, ...endOfBefore };
    const t =
      cross(after.x - before.x, after.y - before.y, after.dx, after.dy) / den;
    return {
      ...point,
      x: before.x + before.dx * t,
      y: before.y + before.dy * t,
    };
  });
  return { ...wall, stripOrientation: -so, points: flipped };
}

// `collinearOnly`: stops after the collinear merges (4a) — each wall stays
// one straight (or tangent) run, no corner nor T junction.
// `bridge` ({ reach, accept? }, « Contour auto »): collinear pieces are also
// merged across a gap of `reach` pixels at most, when `accept(endA, endB)`
// says so (always, without `accept`) — openings of a facade.
// `farCorner` ({ reach, accept }, « Contour auto »): two ends also meet at a
// corner lying up to `reach` pixels AHEAD of both of them, when
// `accept(endA, endB, corner)` says so — a corner eaten by a wall butting
// against it.
function joinWalls(
  walls,
  meterByPx,
  maxPx,
  { collinearOnly = false, bridge = null, farCorner = null } = {}
) {
  const overlapPx = JOIN_OVERLAP_M / meterByPx;
  const collinearTolPx = Math.max(JOIN_MERGE_COLLINEAR_TOL_M / meterByPx, 1);
  const byId = new Map(walls.map((wall) => [wall.id, wall]));
  // Ends already joined at a corner / a T (by point id).
  const done = new Set();

  const getEnds = () =>
    getEligibleWalls([...byId.values()], meterByPx).flatMap(getWallEnds);

  const applyMerge = (merge) => {
    const keep = byId.get(merge.keepId);
    const drop = byId.get(merge.dropId);
    if (!keep || !drop) return;
    const keepPoints = keep.points.map((p) =>
      p.id === merge.keepEndPointId
        ? { ...p, x: merge.junction.x, y: merge.junction.y }
        : p
    );
    const chain = merge.reverseDropped
      ? [...drop.points].reverse()
      : drop.points;
    keep.hasArc = Boolean(keep.hasArc || drop.hasArc);
    keep.points = merge.attachAtStart
      ? [...chain.slice(0, -1), ...keepPoints]
      : [...keepPoints, ...chain.slice(1)];
    byId.delete(drop.id);
  };

  const applyMove = ({ end, pos }) => {
    const wall = byId.get(end.wallId);
    if (!wall || !Number.isFinite(pos?.x) || !Number.isFinite(pos?.y)) return;
    wall.points = wall.points.map((p) =>
      p.id === end.pointId ? { ...p, x: pos.x, y: pos.y } : p
    );
    done.add(end.pointId);
  };

  // Pairs of ends of distinct segments closer than `reach`, nearest first.
  const getPairs = (ends, reach, accept) => {
    const grid = createStampGrid(Math.max(reach, 1));
    const cell = (v) => Math.floor(v / grid.cellSize);
    ends.forEach((end, k) => grid.add(cell(end.point.x), cell(end.point.y), k));
    const pairs = [];
    ends.forEach((end, k) => {
      const c = cell(end.point.x);
      const r = cell(end.point.y);
      for (let dc = -1; dc <= 1; dc++)
        for (let dr = -1; dr <= 1; dr++)
          for (const m of grid.get(c + dc, r + dr) || []) {
            if (m <= k) continue;
            const other = ends[m];
            if (other.segmentKey === end.segmentKey) continue;
            const d = dist(end.point, other.point);
            if (d > reach) continue;
            if (accept(end, other, d)) pairs.push({ a: end, b: other, d });
          }
    });
    return pairs.sort((p, q) => p.d - q.d);
  };

  // Each round takes the nearest pairs, one per wall, until nothing changes.
  const runRounds = (reach, accept, joinPair) => {
    for (let round = 0; round < 50; round++) {
      const used = new Set();
      let changed = false;
      for (const { a, b } of getPairs(getEnds(), reach, accept)) {
        if (used.has(a.wallId) || used.has(b.wallId)) continue;
        if (!joinPair(a, b)) continue;
        used.add(a.wallId);
        used.add(b.wallId);
        changed = true;
      }
      if (!changed) return;
    }
  };

  const sinOf = (a, b) => Math.abs(cross(a.dir.x, a.dir.y, b.dir.x, b.dir.y));
  const bandOf = (end) => end.band[1] - end.band[0];

  const getFlippedEnd = (end) => {
    const wall = byId.get(end.wallId);
    if (wall?.type !== "STRIP") return null;
    if (wall.points.some((p) => done.has(p.id))) return null;
    const flipped = flipStrip(wall, meterByPx);
    const flippedEnd =
      flipped &&
      getEligibleWalls([flipped], meterByPx)
        .flatMap(getWallEnds)
        .find((e) => e.endIndex === end.endIndex);
    return flippedEnd ? { wall: flipped, end: flippedEnd } : null;
  };
  // Merge of two ends by the rule of « Joindre ». Two bands of the same
  // thickness lying on opposite faces of their wall cannot chain: one of them
  // (the shorter path first, never one already joined at a corner) is then
  // moved onto its other face. `isValid` re-checks the pair once an end has
  // moved.
  const getMerge = (a, b, isValid) => {
    const merge = getMergeJunction(a, b, collinearTolPx);
    if (merge) return merge;
    if (
      a.wallId === b.wallId ||
      a.ann.type !== "STRIP" ||
      a.ann.strokeWidth !== b.ann.strokeWidth
    )
      return null;
    const candidates =
      a.pointCount < b.pointCount
        ? [
            [a, b],
            [b, a],
          ]
        : [
            [b, a],
            [a, b],
          ];
    for (const [end, other] of candidates) {
      const flipped = getFlippedEnd(end);
      if (!flipped || !isValid(flipped.end, other)) continue;
      const flippedMerge = getMergeJunction(other, flipped.end, collinearTolPx);
      if (!flippedMerge) continue;
      byId.set(flipped.wall.id, flipped.wall);
      return flippedMerge;
    }
    return null;
  };

  // 4a. Collinear pieces of the same thickness (mouth of a T junction, line
  // cut by a vertex): merged across a gap of one wall thickness at most.
  const collinearReach = 1.15 * maxPx + 1;
  runRounds(
    Math.max(collinearReach, bridge?.reach ?? 0),
    (a, b, d) =>
      a.wallId !== b.wallId &&
      sinOf(a, b) < JOIN_PARALLEL_SIN &&
      a.dir.x * b.dir.x + a.dir.y * b.dir.y < 0 &&
      (d <= collinearReach || !bridge?.accept || bridge.accept(a, b)),
    (a, b) => {
      const merge = getMerge(a, b, () => true);
      if (merge) applyMerge(merge);
      return Boolean(merge);
    }
  );

  if (collinearOnly) return [...byId.values()];

  // 4b. Corners: the two end lines cross next to both ends.
  const getCorner = (a, b) => {
    const den = cross(a.dir.x, a.dir.y, b.dir.x, b.dir.y);
    if (Math.abs(den) < JOIN_PARALLEL_SIN) return null;
    const t =
      cross(b.point.x - a.point.x, b.point.y - a.point.y, b.dir.x, b.dir.y) /
      den;
    const corner = { x: a.point.x + a.dir.x * t, y: a.point.y + a.dir.y * t };
    const reach = 1.5 * Math.max(bandOf(a), bandOf(b)) + 1;
    const da = dist(corner, a.point);
    const db = dist(corner, b.point);
    if (da <= reach && db <= reach) return corner;
    if (!farCorner || da > farCorner.reach || db > farCorner.reach) return null;
    // Ahead of both ends: a far corner never shortens a wall.
    const u =
      (corner.x - b.point.x) * b.dir.x + (corner.y - b.point.y) * b.dir.y;
    if (t < -1 || u < -1) return null;
    return farCorner.accept(a, b, corner) ? corner : null;
  };
  runRounds(
    Math.max(2.2 * maxPx + 2, 2 * (farCorner?.reach ?? 0)),
    (a, b) =>
      !done.has(a.pointId) && !done.has(b.pointId) && Boolean(getCorner(a, b)),
    (a, b) => {
      const merge = getMerge(a, b, (x, y) => Boolean(getCorner(x, y)));
      if (merge) applyMerge(merge);
      else {
        joinCorner(a, b, overlapPx).forEach(applyMove);
        done.add(a.pointId);
        done.add(b.pointId);
      }
      return true;
    }
  );

  // 4c. T junctions: a free end facing the side of another wall enters it.
  const hosts = [];
  for (const wall of getEligibleWalls([...byId.values()], meterByPx))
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
  const placements = [];
  for (const end of getEnds()) {
    if (done.has(end.pointId)) continue;
    let best = null;
    for (const host of hosts) {
      if (host.wallId === end.wallId) continue;
      const reach = 1.5 * (host.band[1] - host.band[0]) + 1;
      if (
        end.point.x < Math.min(host.a.x, host.b.x) - reach ||
        end.point.x > Math.max(host.a.x, host.b.x) + reach ||
        end.point.y < Math.min(host.a.y, host.b.y) - reach ||
        end.point.y > Math.max(host.a.y, host.b.y) + reach
      )
        continue;
      const den = cross(end.dir.x, end.dir.y, host.dir.x, host.dir.y);
      if (Math.abs(den) < JOIN_PARALLEL_SIN) continue;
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
    if (!best) continue;
    const pos = joinT(end, best.host, overlapPx);
    if (pos && dist(pos, end.point) <= 2 * best.reach)
      placements.push({ end, pos });
  }
  placements.forEach(applyMove);

  return [...byId.values()];
}

// Chorded curves back to arcs: square → circle → square points, with the
// code of « Détecter les arcs ».
function restoreArcs(points, tol) {
  const chain = fitArcSplineThroughPolyline(points, { tol })?.chainPoints;
  if (!chain || chain.length < 2) return points;
  return chain.map(({ x, y, type }) =>
    type === "circle" ? { x, y, type } : { x, y }
  );
}

// Drops the vertices lying on the line of their neighbours.
function simplifyPath(points, tolerance) {
  const out = [];
  for (const p of points) {
    if (out.length && dist(out[out.length - 1], p) < 1e-6) continue;
    while (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      // The three points of an arc stay.
      if ([a, b, p].some((q) => q.type === "circle")) break;
      const len = dist(a, p);
      const off =
        len < 1e-9
          ? 0
          : Math.abs(cross(p.x - a.x, p.y - a.y, b.x - a.x, b.y - a.y)) / len;
      const forward = (b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y);
      if (off > tolerance || forward < 0) break;
      out.pop();
    }
    out.push(p);
  }
  return out;
}

// The joined walls as lines to create: arcs restored, vertices lying on the
// line of their neighbours dropped.
function wallsToLines(walls, type, meterByPx, arcTol) {
  const tolerance = Math.max(JOIN_MERGE_COLLINEAR_TOL_M / meterByPx, 1) / 2;
  const lines = [];
  for (const wall of walls) {
    const path = wall.points.map(({ x, y }) => ({ x, y }));
    const points = simplifyPath(
      wall.hasArc ? restoreArcs(path, arcTol) : path,
      tolerance
    );
    if (points.length < 2) continue;
    lines.push({
      type,
      points,
      strokeWidthCm: wall.strokeWidth,
      ...(type === "STRIP" && {
        stripOrientation: (wall.stripOrientation ?? 1) < 0 ? -1 : 1,
      }),
      // « Contour auto »: a contour closing on itself is a closed band.
      ...(wall.closeLine && { closeLine: true }),
    });
  }
  return lines;
}

// Building blocks of « Contour auto » (utils/detectAutoOutline.js): the
// outer walls go through the same mask and the same joining.
export {
  addMaskAnnotations,
  clipPieces,
  createCoverage,
  createWalls,
  flipStrip,
  getArcPath,
  getPieceLength,
  joinWalls,
  offsetAt,
  pointOnAxis,
  wallsToLines,
  widthPx,
};

// Stages 0 → 2 (arcs, pairing, thicknesses): the wall pieces of the vectors,
// before the mask. They only depend on the vectors and on the thickness
// range, so a caller running the detection again and again on the same
// vectors (hover « Ligne auto ») computes them once and hands the result
// back as `prepared`.
export function prepareAutoLines({
  segments,
  meterByPx,
  minThicknessCm = AUTO_LINE_DEFAULT_MIN_CM,
  maxThicknessCm = AUTO_LINE_DEFAULT_MAX_CM,
  rect = null,
  minLengthRatio = 1,
}) {
  if (!(meterByPx > 0)) return { pieces: [], reason: "NO_SCALE" };
  const minCm = Math.min(minThicknessCm, maxThicknessCm);
  const maxCm = Math.max(minThicknessCm, maxThicknessCm);
  if (!(minCm > 0) || !segments?.length)
    return { pieces: [], reason: "NO_WALL" };

  const minPx = (minCm * 0.01) / meterByPx;
  const maxPx = (maxCm * 0.01) / meterByPx;
  // Half a thickness step: a wall of exactly the minimal / maximal thickness
  // is kept whatever the rounding of the drawing.
  const tolPx = (THICKNESS_STEP_CM * 0.005) / meterByPx;

  // Same tolerance for reading the arcs of the vectors and for restoring
  // those of the lines.
  const arcTol = Math.max(0.75, 0.005 / meterByPx);
  const found = findVectorArcs(segments, { tol: arcTol, rect });
  const segs = readSegments(found.segments, minPx - tolPx);
  const pieces = [
    ...dropPatternPieces(
      findPieces(segs, minPx, maxPx, tolPx, null, minLengthRatio),
      segs
    ),
    ...findArcPieces(found.arcs, minPx, maxPx, tolPx),
  ];
  if (pieces.length === 0) return { pieces, reason: "NO_WALL" };
  snapThicknesses(pieces, meterByPx);
  return { pieces, meterByPx, minPx, maxPx, arcTol, minLengthRatio };
}

// Diagnostic: why a wall is, or is not, read at `point` (pixels). Replays the
// stages of the detection on the same inputs and names the first one that
// loses the wall under the point. Returns { code, ... }:
//   NO_VECTOR      no vector line around the point
//   SHORT_SEGMENTS only segments shorter than the minimal thickness
//   ARC            the lines are read as arcs with no concentric twin
//   NO_PARALLEL    no parallel line facing the one under the point
//   THICKNESS      parallel lines out of the thickness range (thicknessCm)
//   DIVERGENT      the two lines are not parallel enough
//   SHORT          the two lines do not face each other long enough
//   BETWEEN        a parallel line between the two cuts the wall
//   PATTERN        regular pattern (same spacing on both sides of a line)
//   MASKED         read, but covered by a visible annotation (maskedBy:
//                  [{ id, type, label, pointCount }] at the point)
//   OK             a wall is read (thicknessCm)
export function explainAutoLinesAt({
  segments,
  meterByPx,
  minThicknessCm = AUTO_LINE_DEFAULT_MIN_CM,
  maxThicknessCm = AUTO_LINE_DEFAULT_MAX_CM,
  maskAnnotations = [],
  point,
}) {
  if (!(meterByPx > 0)) return { code: "NO_SCALE" };
  const minCm = Math.min(minThicknessCm, maxThicknessCm);
  const maxCm = Math.max(minThicknessCm, maxThicknessCm);
  const minPx = (minCm * 0.01) / meterByPx;
  const maxPx = (maxCm * 0.01) / meterByPx;
  const tolPx = (THICKNESS_STEP_CM * 0.005) / meterByPx;
  const arcTol = Math.max(0.75, 0.005 / meterByPx);
  const toCm = (px) => Math.round(px * meterByPx * 1000) / 10;

  // Vector lines around the point.
  const reach = 1.5 * maxPx;
  const countAround = (flat, minLength = 0) => {
    let count = 0;
    for (let i = 0; i + 3 < (flat?.length ?? 0); i += 4) {
      const dx = flat[i + 2] - flat[i];
      const dy = flat[i + 3] - flat[i + 1];
      const lengthSq = dx * dx + dy * dy;
      if (lengthSq < minLength * minLength) continue;
      const t =
        lengthSq < 1e-12
          ? 0
          : Math.max(
              0,
              Math.min(
                1,
                ((point.x - flat[i]) * dx + (point.y - flat[i + 1]) * dy) /
                  lengthSq
              )
            );
      if (
        Math.hypot(
          point.x - flat[i] - dx * t,
          point.y - flat[i + 1] - dy * t
        ) <= reach
      )
        count += 1;
    }
    return count;
  };
  const around = countAround(segments);
  if (around === 0) return { code: "NO_VECTOR" };

  const found = findVectorArcs(segments, { tol: arcTol });
  const straightAround = countAround(found.segments);
  const longAround = countAround(found.segments, minPx - tolPx);
  const base = { around, straightAround, longAround };

  // The point lies in the band between a line and the line facing it.
  const margin = Math.max(2, maxPx / 4);
  const isNear = ({ ref, proj, t0, t1 }) => {
    const t = (point.x - ref.ax) * ref.dx + (point.y - ref.ay) * ref.dy;
    if (t < t0 - margin || t > t1 + margin) return false;
    const o = cross(ref.dx, ref.dy, point.x - ref.ax, point.y - ref.ay);
    const face = offsetAt(proj, Math.max(t0, Math.min(t1, t)));
    return o >= Math.min(0, face) - margin && o <= Math.max(0, face) + margin;
  };

  const segs = readSegments(found.segments, minPx - tolPx);
  const rejects = [];
  const raw = findPieces(segs, minPx, maxPx, tolPx, (reject) => {
    if (isNear(reject)) rejects.push(reject);
  });
  const arcPieces = findArcPieces(found.arcs, minPx, maxPx, tolPx);
  const rawNear = raw.filter(isNear);
  if (rawNear.length === 0) {
    for (const reason of ["BETWEEN", "DIVERGENT", "THICKNESS", "SHORT"]) {
      const reject = rejects
        .filter((r) => r.reason === reason)
        .sort((a, b) => b.t1 - b.t0 - (a.t1 - a.t0))[0];
      if (reject)
        return {
          ...base,
          code: reason,
          thicknessCm: toCm(reject.thickness),
          lengthCm: toCm(reject.t1 - reject.t0),
        };
    }
    if (straightAround < around)
      return { ...base, code: arcPieces.length ? "ARC_WALL" : "ARC" };
    if (longAround === 0) return { ...base, code: "SHORT_SEGMENTS" };
    return { ...base, code: "NO_PARALLEL" };
  }

  const kept = new Set(dropPatternPieces(raw, segs));
  const keptNear = rawNear.filter((piece) => kept.has(piece));
  const thicknessCm = toCm(rawNear[0].thickness);
  if (keptNear.length === 0) return { ...base, code: "PATTERN", thicknessCm };

  const pieces = [...kept, ...arcPieces];
  snapThicknesses(pieces, meterByPx);
  const coverage = createCoverage(Math.max(4 * maxPx, 16));
  addMaskAnnotations(coverage, maskAnnotations, meterByPx);
  const parts = clipPieces(pieces, coverage, minPx);
  const partNear = parts.find(
    (part) =>
      !part.piece.arc && isNear({ ...part.piece, t0: part.t0, t1: part.t1 })
  );
  if (!partNear) {
    // Which annotations cover the axis of the wall next to the point.
    const piece = keptNear[0];
    const t = Math.max(
      piece.t0,
      Math.min(
        piece.t1,
        (point.x - piece.ref.ax) * piece.ref.dx +
          (point.y - piece.ref.ay) * piece.ref.dy
      )
    );
    const axis = pointOnAxis(piece, t);
    const maskedBy = (maskAnnotations || [])
      .filter((annotation) => {
        const own = createCoverage(Math.max(4 * maxPx, 16));
        addMaskAnnotations(own, [annotation], meterByPx);
        return own.has(axis.x, axis.y);
      })
      .map((annotation) => ({
        id: annotation.id,
        type: annotation.type,
        label: annotation.label ?? null,
        pointCount: annotation.points?.length ?? 0,
      }));
    return { ...base, code: "MASKED", thicknessCm, maskedBy };
  }
  return {
    ...base,
    code: "OK",
    thicknessCm: partNear.piece.thicknessCm,
    lengthCm: toCm(partNear.t1 - partNear.t0),
  };
}

// main

// `joinMode` "COLLINEAR": the pieces are only merged with the collinear
// pieces of the same thickness — one line per straight wall, no corner, no T
// junction (hover « Ligne auto »: the line is joined with the EXISTING
// annotations afterwards). `prepared`: result of prepareAutoLines for the
// same vectors and thickness range (the vector arguments are then ignored).
export default function detectAutoLines({
  segments,
  meterByPx,
  minThicknessCm = AUTO_LINE_DEFAULT_MIN_CM,
  maxThicknessCm = AUTO_LINE_DEFAULT_MAX_CM,
  lineType = "STRIP",
  maskAnnotations = [],
  rect = null,
  joinMode = "ALL",
  prepared = null,
}) {
  const stage =
    prepared ??
    prepareAutoLines({
      segments,
      meterByPx,
      minThicknessCm,
      maxThicknessCm,
      rect,
    });
  if (stage.reason) return { lines: [], reason: stage.reason };
  const { pieces, minPx, maxPx, arcTol } = stage;
  meterByPx = stage.meterByPx;

  const coverage = createCoverage(Math.max(4 * maxPx, 16));
  addMaskAnnotations(coverage, maskAnnotations, meterByPx);
  const parts = clipPieces(pieces, coverage, minPx);
  if (parts.length === 0) return { lines: [], reason: "MASKED" };

  const type = lineType === "POLYLINE" ? "POLYLINE" : "STRIP";
  const walls = joinWalls(createWalls(parts, type), meterByPx, maxPx, {
    collinearOnly: joinMode === "COLLINEAR",
  });
  const lines = wallsToLines(walls, type, meterByPx, arcTol);
  return { lines, reason: lines.length ? undefined : "NO_WALL" };
}
