// A network is a GRAPH of anchor points: `points` ([{ id, x, y, locked }])
// linked by `segments` ([{ a, b, via? }], point ids). A segment is straight,
// or — with `via` — the arc of circle from `a` to `b` through the point
// `via` (itself a point of the network).
// Networks stored before the segments (a plain chain) have none: their
// segments are the consecutive pairs of their points.

/** Segments of a network row, the chain fallback included. */
export function getAnchorNetworkSegments(network) {
  const points = network?.points ?? [];
  if (Array.isArray(network?.segments)) {
    const ids = new Set(points.map((p) => p.id));
    return network.segments.filter(
      (s) =>
        ids.has(s?.a) &&
        ids.has(s?.b) &&
        s.a !== s.b &&
        (s.via == null || ids.has(s.via))
    );
  }
  const segments = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    segments.push({ a: points[i].id, b: points[i + 1].id });
  }
  return segments;
}

/**
 * Neighbours of every point, by index: [Set<index>]. The `via` point of an
 * arc is linked to both of its ends.
 */
export function getAnchorNetworkAdjacency(points, segments) {
  const indexById = new Map((points ?? []).map((p, i) => [p.id, i]));
  const adjacency = (points ?? []).map(() => new Set());
  const link = (idA, idB) => {
    const a = indexById.get(idA);
    const b = indexById.get(idB);
    if (a === undefined || b === undefined || a === b) return;
    adjacency[a].add(b);
    adjacency[b].add(a);
  };
  (segments ?? []).forEach((s) => {
    if (s.via == null) {
      link(s.a, s.b);
    } else {
      link(s.a, s.via);
      link(s.via, s.b);
    }
  });
  return adjacency;
}

// SVG arc from `a` to `b` through `via`; a straight line when the three
// points are aligned.
function arcCommand(a, via, b) {
  const d =
    2 * (a.x * (via.y - b.y) + via.x * (b.y - a.y) + b.x * (a.y - via.y));
  if (Math.abs(d) < 1e-9) return `L ${via.x} ${via.y} L ${b.x} ${b.y}`;
  const a2 = a.x * a.x + a.y * a.y;
  const v2 = via.x * via.x + via.y * via.y;
  const b2 = b.x * b.x + b.y * b.y;
  const cx = (a2 * (via.y - b.y) + v2 * (b.y - a.y) + b2 * (a.y - via.y)) / d;
  const cy = (a2 * (b.x - via.x) + v2 * (a.x - b.x) + b2 * (via.x - a.x)) / d;
  const r = Math.hypot(a.x - cx, a.y - cy);
  // More than a half turn when the angle seen from `via` is acute.
  const large =
    (a.x - via.x) * (b.x - via.x) + (a.y - via.y) * (b.y - via.y) > 0 ? 1 : 0;
  const sweep =
    (via.x - a.x) * (b.y - via.y) - (via.y - a.y) * (b.x - via.x) > 0 ? 1 : 0;
  return `A ${r} ${r} 0 ${large} ${sweep} ${b.x} ${b.y}`;
}

/** SVG path of a network (frame of `points`). */
export function getAnchorNetworkPath(points, segments) {
  const byId = new Map((points ?? []).map((p) => [p.id, p]));
  const parts = [];
  let lastId = null;
  (segments ?? []).forEach((s) => {
    const a = byId.get(s.a);
    const b = byId.get(s.b);
    const via = s.via == null ? null : byId.get(s.via);
    if (!a || !b) return;
    if (lastId !== s.a) parts.push(`M ${a.x} ${a.y}`);
    parts.push(via ? arcCommand(a, via, b) : `L ${b.x} ${b.y}`);
    lastId = s.b;
  });
  return parts.join(" ");
}
