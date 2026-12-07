import applyInnerLineSegments from "./applyInnerLineSegments";
import { pointInRing, projectOnSegment } from "./buildInnerLineCommit";
import { getInnerLineVertexIds, getValidInnerLines } from "./getInnerLineEdges";

const num = (v) => Number(v) || 0;

// Geometry of the valid inner lines of an annotation, to capture BEFORE a
// write that reshapes its region (a cut added, the contour notched and its
// ids re-minted): [{ line, a, b }] with a / b = { id, x, y, offsetTop,
// offsetBottom } in image pixels.
export function snapshotInnerLines(annotation, positions) {
  const refById = new Map();
  for (const ref of annotation?.points || []) refById.set(ref.id, ref);
  for (const ref of annotation?.innerPoints || []) refById.set(ref.id, ref);
  const end = (id) => {
    const p = positions.get(id);
    if (!p) return null;
    const ref = refById.get(id);
    return {
      id,
      x: p.x,
      y: p.y,
      offsetTop: num(ref?.offsetTop),
      offsetBottom: num(ref?.offsetBottom),
    };
  };
  const out = [];
  for (const line of getValidInnerLines(annotation)) {
    const a = end(line.points[0].pointId);
    const b = end(line.points[1].pointId);
    if (a && b) out.push({ line, a, b });
  }
  return out;
}

// Crossing of [a, b] with [c, d], touching included: { t, u }, else null
// (parallel segments never cross here).
export function segmentHit(a, b, c, d) {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-12) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / denom;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u };
}

// Distance from p to the boundary of a ring.
export function distanceToRing(p, ring) {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const proj = projectOnSegment(p, ring[i], ring[(i + 1) % ring.length]);
    if (proj && proj.d < best) best = proj.d;
  }
  return best;
}

// Recomputes the inner lines of a POLYGON after its region changed — a cut
// was added, or an opening notched the contour (see applyOpeningOnPolygon:
// the contour ids are then re-minted).
//
// Inputs:
//   - annotation: the RAW db row AFTER the change (refs only)
//   - positions: Map<pointId, {x, y}> in image pixels of its refs
//   - before: snapshotInnerLines() of the row BEFORE the change
//   - makeId, tolerance (pixels)
//
// Each line is clipped to the region (inside the contour, outside the cuts):
//   - the parts in the void are removed, with the inner points lying there;
//   - an end on the edge of a cut becomes an inner point placed on that edge
//     (heights interpolated along the line);
//   - an end on the contour reuses the vertex found there, else a contour
//     vertex is inserted;
//   - an untouched line is kept as it is; a clipped AUTO line is dropped (the
//     auto sync re-creates the folds).
//
// Returns null when nothing changes, else { pointRows (pixels), updates }.
export default function clipInnerLinesToRegion({
  annotation,
  positions,
  before,
  makeId,
  tolerance = 1,
}) {
  if (!annotation || !Array.isArray(before) || before.length === 0) return null;
  const at = (id) => positions.get(id);
  const contour = annotation.points || [];
  if (contour.length < 3 || contour.some((ref) => !at(ref.id))) return null;
  const ring = contour.map((ref) => at(ref.id));
  const cutRings = (annotation.cuts || [])
    .map((cut) => (cut?.points || []).map((ref) => at(ref.id)).filter(Boolean))
    .filter((r) => r.length >= 3);
  const inRegion = (p) =>
    pointInRing(p, ring) && !cutRings.some((r) => pointInRing(p, r));
  const boundaryDistance = (p) =>
    Math.min(
      distanceToRing(p, ring),
      ...cutRings.map((r) => distanceToRing(p, r))
    );

  const edges = [];
  const pushEdges = (r, isCut) =>
    r.forEach((c, i) => edges.push({ c, d: r[(i + 1) % r.length], isCut }));
  pushEdges(ring, false);
  cutRings.forEach((r) => pushEdges(r, true));

  // Inner points now in the void (a point ON a boundary stays).
  const innerPoints = annotation.innerPoints || [];
  const lost = new Set();
  for (const ref of innerPoints) {
    const p = at(ref.id);
    if (!p || (!inRegion(p) && boundaryDistance(p) > tolerance))
      lost.add(ref.id);
  }
  const validIds = getInnerLineVertexIds(annotation);
  const endOk = (end) => validIds.has(end.id) && !lost.has(end.id);

  const kept = [];
  const segments = [];
  let changed = lost.size > 0;

  for (const { line, a, b } of before) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(len > tolerance)) {
      changed = true;
      continue;
    }
    const pointAt = (t) => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    });

    // Stops along the line: its ends and where it meets a boundary (hits
    // closer than the tolerance are one stop — a contour hit wins).
    const hits = [];
    for (const edge of edges) {
      const hit = segmentHit(a, b, edge.c, edge.d);
      if (hit) hits.push({ t: hit.t, isCut: edge.isCut });
    }
    hits.sort((h1, h2) => h1.t - h2.t);
    const stops = [{ t: 0, end: a }];
    for (const hit of hits) {
      if (hit.t * len <= tolerance || (1 - hit.t) * len <= tolerance) continue;
      const last = stops[stops.length - 1];
      if (!last.end && (hit.t - last.t) * len <= tolerance) {
        if (!hit.isCut) last.isCut = false;
        continue;
      }
      stops.push({ t: hit.t, isCut: hit.isCut });
    }
    stops.push({ t: 1, end: b });

    // Runs of consecutive intervals lying in the region.
    const pieces = [];
    let open = null;
    for (let i = 0; i < stops.length - 1; i++) {
      const inside = inRegion(pointAt((stops[i].t + stops[i + 1].t) / 2));
      if (inside && !open) open = { from: stops[i] };
      if (inside) open.to = stops[i + 1];
      if (!inside && open) {
        pieces.push(open);
        open = null;
      }
    }
    if (open) pieces.push(open);

    const intact =
      endOk(a) &&
      endOk(b) &&
      pieces.length === 1 &&
      pieces[0].from.end === a &&
      pieces[0].to.end === b;
    if (intact) {
      kept.push(line);
      continue;
    }
    changed = true;
    if (line.isAuto) continue;

    const lineProps = line.isoHeight ? { isoHeight: line.isoHeight } : null;
    const drawn = (stop) => {
      const offsets = {
        offsetTop: a.offsetTop + (b.offsetTop - a.offsetTop) * stop.t,
        offsetBottom:
          a.offsetBottom + (b.offsetBottom - a.offsetBottom) * stop.t,
      };
      if (stop.end) {
        const point = { x: stop.end.x, y: stop.end.y, offsets };
        if (endOk(stop.end)) point.existingPointId = stop.end.id;
        return point;
      }
      return { ...pointAt(stop.t), offsets, onCutEdge: Boolean(stop.isCut) };
    };
    for (const piece of pieces) {
      segments.push({
        points: [drawn(piece.from), drawn(piece.to)],
        lineProps,
      });
    }
  }
  if (!changed) return null;

  const applied = applyInnerLineSegments({
    annotation: {
      ...annotation,
      innerLines: kept,
      innerPoints: innerPoints.filter((ref) => !lost.has(ref.id)),
    },
    positions,
    segments,
    makeId,
    tolerance,
  });

  // An inner point which lost all its lines goes with them — unless it
  // carries a height (same rule as deleteInnerLinesService).
  const endsOf = (lines) =>
    new Set(lines.flatMap((l) => (l?.points || []).map((p) => p?.pointId)));
  const wasUsed = endsOf(before.map((entry) => entry.line));
  const used = endsOf(applied.annotation.innerLines || []);
  const nextInnerPoints = (applied.annotation.innerPoints || []).filter(
    (ref) =>
      used.has(ref.id) ||
      !wasUsed.has(ref.id) ||
      num(ref.offsetTop) ||
      num(ref.offsetBottom)
  );

  const liveIds = new Set([
    ...(applied.annotation.points || []).map((ref) => ref.id),
    ...nextInnerPoints.map((ref) => ref.id),
  ]);
  return {
    pointRows: applied.pointRows.filter((row) => liveIds.has(row.id)),
    updates: {
      ...applied.updates,
      innerLines: applied.annotation.innerLines || [],
      innerPoints: nextInnerPoints,
    },
  };
}
