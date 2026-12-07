// Splits a « Crayon » trace against the surfaces underneath (pure, pixel
// space).
//
// path: [{ x, y, ...snap metadata }] — straight vertices (arcs expanded by
//   the caller); closed: the last vertex joins the first one.
// hosts: [{ id, contour: [{x, y}], cuts: [[{x, y}]] }] — candidate surfaces,
//   rings expanded to straight vertices too.
// epsilon (pixels): a crossing closer than this to a segment end is that end
//   (a trace started ON a contour does not leave a sliver behind).
//
// Every segment is cut where it crosses a ring, and each piece goes to the
// host holding its middle — the smallest one when surfaces overlap, none in
// a cut — or to no host (outside). Consecutive pieces of the same owner are
// chained back. A piece running ALONG a ring (its middle within epsilon of
// it) is `onBoundary`: neither in nor out — a surface drawn against another
// one shares an edge with it without being « on » it.
//
// Returns { pieces: [{ hostId (null: outside), onBoundary, points }],
// hasInside }.
// The drawn vertices keep their properties; a crossing point is a plain
// { x, y } (+ onCutEdge on a cut ring). The chain of a closed trace that
// stays with one owner ends on a copy of its first point.
export default function splitPencilPath({
  path,
  closed = false,
  hosts = [],
  epsilon = 1e-3,
}) {
  const points = (path ?? []).filter(
    (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)
  );
  if (points.length < 2) return { pieces: [], hasInside: false };

  const regions = hosts
    .filter((host) => host?.contour?.length >= 3)
    .map((host) => ({
      id: host.id,
      contour: host.contour,
      cuts: (host.cuts ?? []).filter((cut) => cut?.length >= 3),
      area: Math.abs(signedArea(host.contour)),
    }))
    .sort((a, b) => a.area - b.area);

  const isOnBoundary = (p) =>
    regions.some((region) =>
      [region.contour, ...region.cuts].some((ring) =>
        ring.some(
          (a, i) =>
            distanceToSegment(p, a, ring[(i + 1) % ring.length]) <= epsilon
        )
      )
    );
  const ownerOf = (p) => {
    for (const region of regions) {
      if (!pointInRing(p, region.contour)) continue;
      if (region.cuts.some((cut) => pointInRing(p, cut))) continue;
      return region.id;
    }
    return null;
  };

  // --- 1. Segments → sub-segments with an owner ---------------------------

  const count = closed ? points.length : points.length - 1;
  const subs = []; // { a, b, hostId }
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 1e-9) continue;

    const crossings = [];
    for (const region of regions) {
      collectCrossings(a, b, region.contour, false, crossings);
      for (const cut of region.cuts) {
        collectCrossings(a, b, cut, true, crossings);
      }
    }
    crossings.sort((p, q) => p.t - q.t);

    const stops = [a];
    let lastT = 0;
    for (const crossing of crossings) {
      if (crossing.t * length <= epsilon) continue;
      if ((1 - crossing.t) * length <= epsilon) continue;
      if ((crossing.t - lastT) * length <= 1e-6) continue;
      stops.push({
        x: a.x + (b.x - a.x) * crossing.t,
        y: a.y + (b.y - a.y) * crossing.t,
        ...(crossing.onCut ? { onCutEdge: true } : {}),
      });
      lastT = crossing.t;
    }
    stops.push(b);

    for (let k = 0; k < stops.length - 1; k++) {
      const p = stops[k];
      const q = stops[k + 1];
      const middle = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      const onBoundary = isOnBoundary(middle);
      subs.push({
        a: p,
        b: q,
        onBoundary,
        hostId: onBoundary ? null : ownerOf(middle),
      });
    }
  }
  if (subs.length === 0) return { pieces: [], hasInside: false };

  // --- 2. Sub-segments → chains per owner ---------------------------------

  const pieces = [];
  for (const sub of subs) {
    const last = pieces[pieces.length - 1];
    if (
      last &&
      last.hostId === sub.hostId &&
      last.onBoundary === sub.onBoundary
    )
      last.points.push(sub.b);
    else
      pieces.push({
        hostId: sub.hostId,
        onBoundary: sub.onBoundary,
        points: [sub.a, sub.b],
      });
  }
  if (closed) {
    const first = pieces[0];
    const last = pieces[pieces.length - 1];
    if (
      pieces.length > 1 &&
      first.hostId === last.hostId &&
      first.onBoundary === last.onBoundary
    ) {
      // The loop start falls in the middle of a chain: join its two halves.
      first.points = [...last.points, ...first.points.slice(1)];
      pieces.pop();
    } else if (pieces.length === 1) {
      // One owner all the way round: the chain ends on its first point.
      const chain = first.points;
      chain[chain.length - 1] = { ...chain[0] };
    }
  }

  return {
    pieces,
    hasInside: pieces.some((piece) => piece.hostId !== null),
  };
}

// --- helpers

function collectCrossings(a, b, ring, onCut, out) {
  for (let i = 0; i < ring.length; i++) {
    const hit = intersect(a, b, ring[i], ring[(i + 1) % ring.length]);
    if (hit !== null) out.push({ t: hit, onCut });
  }
}

// Parameter along ab of its crossing with cd (touching included), or null
// (parallel segments: null).
function intersect(a, b, c, d) {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-15) return null;
  const u = ((c.x - a.x) * sy - (c.y - a.y) * sx) / denom;
  const v = ((c.x - a.x) * ry - (c.y - a.y) * rx) / denom;
  const eps = 1e-9;
  if (u < -eps || u > 1 + eps || v < -eps || v > 1 + eps) return null;
  return Math.min(1, Math.max(0, u));
}

function distanceToSegment(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq < 1e-18
      ? 0
      : Math.min(
          1,
          Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq)
        );
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

function pointInRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

function signedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}
