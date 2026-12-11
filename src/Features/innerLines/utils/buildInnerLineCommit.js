import {
  SEGMENT_FLAG_FIELDS,
  segmentIdxToPointIds,
} from "Features/annotations/utils/segmentFlags";
import { expandArcsInPath } from "Features/geometry/utils/arcSampling";

import { getValidInnerLines } from "./getInnerLineEdges";

// Chords per half arc of the rings the « inside the surface » tests run on.
const ARC_SAMPLES = 16;

// Pure core of the « Ligne intérieure » commit: turns a drawn polyline into
// inner lines of a POLYGON (see getInnerLineEdges for the storage model).
//
// Inputs:
//   - annotation: the RAW db row (refs only)
//   - positions: Map<pointId, {x, y}> in image pixels, for every ref of the
//     contour, the cuts and the inner points
//   - drawnPoints: [{x, y, existingPointId?, snapSegment?}] in image pixels
//     (the InteractionLayer drawing points, snap metadata included). Two
//     optional fields serve the recomputation after a cut change (see
//     applyInnerLineSegments): `onCutEdge` — the point sits on the edge of a
//     cut, it is accepted as an inner point without the inside test — and
//     `offsets` ({offsetTop, offsetBottom}) for the inner point it creates.
//   - lineProps: fields copied on every created line (e.g. { isoHeight })
//   - makeId: () => new unique id
//   - tolerance: pixels under which a click counts as ON a vertex / an edge
//
// Each drawn point becomes a vertex:
//   - on a contour vertex or an inner point: that id is reused;
//   - on a contour edge: a contour vertex is inserted there (offsets
//     interpolated, segment flags carried over) — refused on an arc;
//   - on an inner line: a new inner point splits that line;
//   - free, inside the polygon and outside its cuts: a new inner point
//     (offsets 0); anywhere else the point is dropped and breaks the chain.
// Each pair of consecutive vertices becomes one inner line, split where it
// crosses an existing one (shared new inner point); a segment leaving the
// polygon is dropped.
// « Inside » is read on the REAL contour / openings: their arcs (S-C-S) are
// expanded, the chords between their control points are no limit.
//
// Returns null when no line results, else:
//   { pointRows: [{id, x, y}] (pixels, rows to add to db.points),
//     updates: partial annotation row, lineIds: ids of the created lines }
export default function buildInnerLineCommit({
  annotation,
  positions,
  drawnPoints,
  makeId,
  tolerance = 1,
  lineProps = null,
}) {
  if (!annotation || !Array.isArray(drawnPoints) || drawnPoints.length < 2)
    return null;

  let contour = [...(annotation.points || [])];
  if (contour.length < 3) return null;
  let innerPoints = [...(annotation.innerPoints || [])];
  let lines = getValidInnerLines(annotation).map((line) => ({ ...line }));
  const pos = new Map(positions);
  const createdRows = new Map(); // id -> {id, x, y}
  const createdLineIds = [];
  // Flag id arrays touched by a contour insertion (migrate-on-write).
  const flagUpdates = {};

  const at = (id) => pos.get(id);
  if (contour.some((ref) => !at(ref.id))) return null;
  innerPoints = innerPoints.filter((ref) => at(ref.id));
  // Ring of refs → its positions, arcs expanded.
  const expandRing = (refs) => {
    const ring = refs
      .map((ref) => {
        const p = at(ref?.id);
        return p ? { x: p.x, y: p.y, type: ref.type } : null;
      })
      .filter(Boolean);
    return ring.some((p) => p.type === "circle")
      ? expandArcsInPath(ring, ARC_SAMPLES, true)
      : ring;
  };
  const isArcEdge = (i) =>
    contour[i].type === "circle" ||
    contour[(i + 1) % contour.length].type === "circle";
  const cutRings = (annotation.cuts || [])
    .map((cut) => expandRing(cut?.points || []))
    .filter((ring) => ring.length >= 3);

  const contourRing = () => expandRing(contour);
  const isInside = (p) =>
    pointInRing(p, contourRing()) &&
    !cutRings.some((ring) => pointInRing(p, ring));
  const num = (v) => Number(v) || 0;
  const offsetsOf = (id) => {
    const ref =
      contour.find((r) => r.id === id) || innerPoints.find((r) => r.id === id);
    return { top: num(ref?.offsetTop), bottom: num(ref?.offsetBottom) };
  };
  const lerpOffsets = (idA, idB, t) => {
    const a = offsetsOf(idA);
    const b = offsetsOf(idB);
    return {
      offsetTop: a.top + (b.top - a.top) * t,
      offsetBottom: a.bottom + (b.bottom - a.bottom) * t,
    };
  };
  const addPosition = (p) => {
    const id = makeId();
    pos.set(id, { x: p.x, y: p.y });
    createdRows.set(id, { id, x: p.x, y: p.y });
    return id;
  };
  const addInnerPoint = (p, offsets) => {
    const id = addPosition(p);
    innerPoints.push({
      id,
      type: "square",
      offsetBottom: offsets?.offsetBottom ?? 0,
      offsetTop: offsets?.offsetTop ?? 0,
    });
    return id;
  };
  const lineEnds = (line) => [line.points[0].pointId, line.points[1].pointId];
  // Replaces `line` by two lines meeting at `midId` (flags kept).
  const splitLine = (line, midId) => {
    const [a, b] = lineEnds(line);
    const idx = lines.indexOf(line);
    const second = {
      ...line,
      id: makeId(),
      points: [{ pointId: midId }, { pointId: b }],
    };
    lines.splice(
      idx,
      1,
      { ...line, points: [{ pointId: a }, { pointId: midId }] },
      second
    );
    if (createdLineIds.includes(line.id)) createdLineIds.push(second.id);
  };

  const flagIds = (idField, idxField) => {
    if (flagUpdates[idField]) return flagUpdates[idField];
    if (Array.isArray(annotation[idField])) return annotation[idField];
    if (Array.isArray(annotation[idxField])) {
      return segmentIdxToPointIds(annotation[idxField], annotation.points, {
        closed: true,
      });
    }
    return null;
  };
  // New contour vertex on segment i (contour[i] → contour[i + 1]).
  const insertContourVertex = (i, p) => {
    const start = contour[i];
    const end = contour[(i + 1) % contour.length];
    if (start.type === "circle" || end.type === "circle") return null;
    const a = at(start.id);
    const b = at(end.id);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const t = len > 0 ? Math.hypot(p.x - a.x, p.y - a.y) / len : 0;
    const offsets = lerpOffsets(start.id, end.id, Math.max(0, Math.min(1, t)));
    const id = addPosition(p);
    const ref = { id, type: "square" };
    if (offsets.offsetTop) ref.offsetTop = offsets.offsetTop;
    if (offsets.offsetBottom) ref.offsetBottom = offsets.offsetBottom;
    // The second half of the split segment keeps the flags of the first.
    for (const { idField, idxField } of SEGMENT_FLAG_FIELDS) {
      const ids = flagIds(idField, idxField);
      if (!ids) continue;
      // A legacy idx field is always migrated: the insertion shifts indices.
      if (ids.includes(start.id)) flagUpdates[idField] = [...ids, id];
      else if (!Array.isArray(annotation[idField])) flagUpdates[idField] = ids;
      if (Array.isArray(annotation[idxField])) flagUpdates[idxField] = null;
    }
    contour = [...contour.slice(0, i + 1), ref, ...contour.slice(i + 1)];
    return id;
  };

  // --- 1. Drawn points → vertex ids (null: dropped) -----------------------

  const vertexIds = () => [
    ...contour.map((r) => r.id),
    ...innerPoints.map((r) => r.id),
  ];
  const resolveVertex = (p) => {
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) return null;
    const ids = vertexIds();
    if (p.existingPointId && ids.includes(p.existingPointId))
      return p.existingPointId;
    let best = null;
    for (const id of ids) {
      const q = at(id);
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= tolerance && (!best || d < best.d)) best = { id, d };
    }
    if (best) return best.id;

    // Contour edge: the snapped segment first, else the nearest one.
    const seg = p.snapSegment;
    if (seg && seg.annotationId === annotation.id && seg.cutIndex == null) {
      const i = contour.findIndex((ref, k) => {
        const next = contour[(k + 1) % contour.length];
        return (
          (ref.id === seg.segmentStartId && next.id === seg.segmentEndId) ||
          (ref.id === seg.segmentEndId && next.id === seg.segmentStartId)
        );
      });
      if (i >= 0) {
        const proj = projectOnSegment(
          p,
          at(contour[i].id),
          at(contour[(i + 1) % contour.length].id)
        );
        if (proj && proj.t > 0 && proj.t < 1)
          return insertContourVertex(i, proj);
      }
    }
    let nearest = null;
    contour.forEach((ref, i) => {
      // the chord of an arc is not an edge of the contour
      if (isArcEdge(i)) return;
      const proj = projectOnSegment(
        p,
        at(ref.id),
        at(contour[(i + 1) % contour.length].id)
      );
      if (proj && proj.d <= tolerance && (!nearest || proj.d < nearest.d))
        nearest = { ...proj, i };
    });
    if (nearest) return insertContourVertex(nearest.i, nearest);

    // Existing inner line: split it at a new inner point.
    let onLine = null;
    for (const line of lines) {
      const [a, b] = lineEnds(line);
      const proj = projectOnSegment(p, at(a), at(b));
      if (proj && proj.d <= tolerance && (!onLine || proj.d < onLine.d))
        onLine = { ...proj, line, a, b };
    }
    if (onLine) {
      const id = addInnerPoint(
        onLine,
        lerpOffsets(onLine.a, onLine.b, onLine.t)
      );
      splitLine(onLine.line, id);
      return id;
    }

    if (!p.onCutEdge && !isInside(p)) return null;
    return addInnerPoint(p, p.offsets ?? null);
  };
  const chain = drawnPoints.map(resolveVertex);

  // --- 2. Consecutive vertices → lines -------------------------------------

  const isContourEdge = (a, b) => {
    const i = contour.findIndex((ref) => ref.id === a);
    const j = contour.findIndex((ref) => ref.id === b);
    if (i < 0 || j < 0) return false;
    const n = contour.length;
    return (i + 1) % n === j || (j + 1) % n === i;
  };
  const findLine = (a, b) =>
    lines.find((line) => {
      const [c, d] = lineEnds(line);
      return (c === a && d === b) || (c === b && d === a);
    });
  const areaEps = 1e-9;

  const queue = [];
  for (let i = 0; i < chain.length - 1; i++) {
    if (chain[i] && chain[i + 1]) queue.push([chain[i], chain[i + 1]]);
  }
  let guard = 0;
  while (queue.length > 0) {
    if (++guard > 5000) return null;
    const [a, b] = queue.shift();
    if (a === b || isContourEdge(a, b)) continue;
    // Drawn over an AUTO line: it becomes the user's (tag dropped).
    const existing = findLine(a, b);
    if (existing) {
      if (existing.isAuto) {
        const adopted = { ...existing };
        delete adopted.isAuto;
        lines[lines.indexOf(existing)] = adopted;
        createdLineIds.push(adopted.id);
      }
      continue;
    }
    const pa = at(a);
    const pb = at(b);

    // Passing over a vertex: split there.
    let over = null;
    for (const id of vertexIds()) {
      if (id === a || id === b) continue;
      const proj = projectOnSegment(at(id), pa, pb);
      if (!proj || proj.d > tolerance || proj.t <= 0 || proj.t >= 1) continue;
      if (!over || proj.t < over.t) over = { id, t: proj.t };
    }
    if (over) {
      queue.unshift([a, over.id], [over.id, b]);
      continue;
    }

    const ring = contourRing();
    const leaves = ring.some((c, i) =>
      properIntersection(pa, pb, c, ring[(i + 1) % ring.length], areaEps)
    );
    if (leaves) continue;
    if (!isInside({ x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 })) continue;

    // Crossing an existing line: both split at a shared new inner point.
    let crossed = null;
    for (const line of lines) {
      const [c, d] = lineEnds(line);
      const hit = properIntersection(pa, pb, at(c), at(d), areaEps);
      if (hit) {
        crossed = { line, c, d, hit };
        break;
      }
    }
    if (crossed) {
      const { line, c, d, hit } = crossed;
      const id = addInnerPoint(
        { x: pa.x + (pb.x - pa.x) * hit.t, y: pa.y + (pb.y - pa.y) * hit.t },
        lerpOffsets(c, d, hit.u)
      );
      splitLine(line, id);
      queue.unshift([a, id], [id, b]);
      continue;
    }

    const id = makeId();
    lines.push({
      ...(lineProps || {}),
      id,
      points: [{ pointId: a }, { pointId: b }],
    });
    createdLineIds.push(id);
  }
  if (createdLineIds.length === 0) return null;

  // --- 3. Drop the created inner points left without a line ----------------

  const used = new Set(lines.flatMap(lineEnds));
  innerPoints = innerPoints.filter((ref) => {
    if (!createdRows.has(ref.id) || used.has(ref.id)) return true;
    createdRows.delete(ref.id);
    return false;
  });

  const updates = { innerLines: lines, ...flagUpdates };
  const contourChanged = contour.length !== (annotation.points || []).length;
  if (contourChanged) updates.points = contour;
  if (
    innerPoints.length !== (annotation.innerPoints || []).length ||
    innerPoints.some((ref) => createdRows.has(ref.id))
  ) {
    updates.innerPoints = innerPoints;
  }

  return {
    pointRows: [...createdRows.values()],
    updates,
    lineIds: createdLineIds.filter((id) => lines.some((l) => l.id === id)),
  };
}

export function pointInRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

// Projection of p on segment [a, b]: { x, y, t (clamped to [0, 1]), d }.
export function projectOnSegment(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  if (len2 < 1e-18) return null;
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  const x = a.x + abx * t;
  const y = a.y + aby * t;
  return { x, y, t, d: Math.hypot(p.x - x, p.y - y) };
}

// Proper crossing of [a, b] and [c, d] (interiors only): { t, u }, else null.
function properIntersection(a, b, c, d, eps) {
  const orient = (p, q, r) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (Math.abs(o1) <= eps || Math.abs(o2) <= eps) return null;
  if (Math.abs(o3) <= eps || Math.abs(o4) <= eps) return null;
  if (o1 > 0 === o2 > 0 || o3 > 0 === o4 > 0) return null;
  return { t: o3 / (o3 - o4), u: o1 / (o1 - o2) };
}
