import { ANCHOR_CONNECTION_TOLERANCE_PX } from "../constants/anchorNetworks.js";

// A drawn line as a piece of network graph, from the points of a polyline
// draw ([{x, y, type?}], `type: "circle"` = control point of an arc between
// its two neighbours, like a POLYLINE annotation) and its `closed` flag.
// Returns { points: [{x, y}], segments: [{ a, b, via? }] } — segment ends
// are INDEXES in `points`.
export function buildAnchorNetworkDraw(rawPoints, { closed = false } = {}) {
  // Consecutive duplicates (double click) are dropped.
  const points = [];
  (rawPoints ?? []).forEach((p) => {
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) return;
    const last = points[points.length - 1];
    if (last && Math.hypot(last.x - p.x, last.y - p.y) < 1e-6) return;
    points.push({ x: p.x, y: p.y, type: p.type });
  });
  const n = points.length;
  const isClosed = closed && n >= 3;
  const isArc = (i) => points[i]?.type === "circle";
  const segments = [];
  const count = isClosed ? n : n - 1;
  let i = 0;
  while (i < count) {
    const mid = (i + 1) % n;
    const end = (i + 2) % n;
    const canArc =
      isArc(mid) && !isArc(i) && !isArc(end) && (isClosed || i + 2 < n);
    if (canArc && end !== i) {
      segments.push({ a: i, b: end, via: mid });
      i += 2;
    } else {
      segments.push({ a: i, b: (i + 1) % n });
      i += 1;
    }
  }
  return { points: points.map(({ x, y }) => ({ x, y })), segments };
}

const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

// Parameter of the projection of `p` on [a, b] when `p` lies on the segment,
// away from its ends (`tolerance`); else null.
function paramOnSegment(p, a, b, tolerance) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-12) return null;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  if (t <= 0 || t >= 1) return null;
  const proj = { x: a.x + t * dx, y: a.y + t * dy };
  if (dist(p, proj) > tolerance) return null;
  if (dist(p, a) <= tolerance || dist(p, b) <= tolerance) return null;
  return t;
}

// Crossing point of [a, b] and [c, d] (not parallel), else null.
function crossing(a, b, c, d) {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + t * rx, y: a.y + t * ry };
}

// Meeting of a drawn line with the networks of the base map: the networks it
// touches and the drawn line become ONE network.
// The line meets a network when
// - one of its points lies on a point of the network (shared point);
// - one of its points lies on a straight segment of the network, or a point
//   of the network lies on one of its straight segments (the segment is cut
//   there);
// - one of its straight segments crosses a straight segment of the network
//   (both are cut at the crossing).
// Arcs only meet by their points.
//
// - `networks`: [{ id, points: [{ id, x, y, ... }], segments: [{a, b, via?}] }]
//   (segments by point id);
// - `draw`: buildAnchorNetworkDraw output;
// - `createId`: () => id of a new point.
// All in the same frame (px of the base map).
// Returns { networkIds, points, segments }: `networkIds` = the networks met
// (empty: a new network), `points` / `segments` = the resulting network. The
// points of the met networks come first, untouched; the new ones follow as
// { id, x, y, isNew: true }.
export default function mergeAnchorNetworkDraw({
  networks,
  draw,
  createId,
  tolerance = ANCHOR_CONNECTION_TOLERANCE_PX,
}) {
  const nets = (networks ?? []).map((network) => {
    const byId = new Map(network.points.map((p) => [p.id, p]));
    return { ...network, byId };
  });

  // 1. Nodes of the drawn line, the coincident ones merged (a line closed by
  // a click on its first point shares it).
  const nodes = [];
  const addNode = (p) => {
    const hit = nodes.findIndex((q) => dist(p, q) <= tolerance);
    if (hit !== -1) return hit;
    nodes.push({ x: p.x, y: p.y });
    return nodes.length - 1;
  };
  const nodeOf = (draw?.points ?? []).map(addNode);

  // 2. Segments of the drawn line, the straight ones cut where they meet a
  // network (point of a network on them, crossing with a straight segment).
  const drawSegments = [];
  (draw?.segments ?? []).forEach((s) => {
    const a = nodeOf[s.a];
    const b = nodeOf[s.b];
    if (a === undefined || b === undefined) return;
    if (s.via != null) {
      const via = nodeOf[s.via];
      if (via !== undefined && a !== via && b !== via) {
        drawSegments.push({ a, b, via });
      }
      return;
    }
    if (a === b) return;
    const pa = nodes[a];
    const pb = nodes[b];
    const cuts = [];
    const addCut = (p) => {
      const t = paramOnSegment(p, pa, pb, tolerance);
      if (t !== null) cuts.push({ t, p });
    };
    nets.forEach((network) => {
      network.points.forEach(addCut);
      network.segments.forEach((e) => {
        if (e.via != null) return;
        const x = crossing(
          pa,
          pb,
          network.byId.get(e.a),
          network.byId.get(e.b)
        );
        if (x) addCut(x);
      });
    });
    cuts.sort((c1, c2) => c1.t - c2.t);
    let from = a;
    cuts.forEach(({ p }) => {
      const node = addNode(p);
      if (node === from || node === b) return;
      drawSegments.push({ a: from, b: node });
      from = node;
    });
    if (from !== b) drawSegments.push({ a: from, b });
  });

  // 3. Every node against the networks: on a point (shared), or on a
  // straight segment (cut there).
  const nodeIds = nodes.map(() => null);
  const met = new Set();
  // network id → Map(segment → [{ t, node }])
  const splits = new Map();
  nodes.forEach((node, index) => {
    for (const network of nets) {
      const hit = network.points.find((p) => dist(p, node) <= tolerance);
      if (hit) {
        nodeIds[index] = hit.id;
        met.add(network.id);
        return;
      }
    }
    for (const network of nets) {
      for (const segment of network.segments) {
        if (segment.via != null) continue;
        const t = paramOnSegment(
          node,
          network.byId.get(segment.a),
          network.byId.get(segment.b),
          tolerance
        );
        if (t === null) continue;
        if (!splits.has(network.id)) splits.set(network.id, new Map());
        const bySegment = splits.get(network.id);
        if (!bySegment.has(segment)) bySegment.set(segment, []);
        bySegment.get(segment).push({ t, index });
        met.add(network.id);
        return;
      }
    }
  });

  // 4. The resulting network.
  const points = [];
  const segments = [];
  const seen = new Set();
  const pushSegment = (a, b, via) => {
    if (a === b) return;
    const key =
      via == null
        ? [a, b].sort().join("|")
        : `${[a, b].sort().join("|")}|${via}`;
    if (seen.has(key)) return;
    seen.add(key);
    segments.push(via == null ? { a, b } : { a, b, via });
  };
  nodes.forEach((node, index) => {
    if (nodeIds[index] === null) nodeIds[index] = createId();
  });

  const metNetworks = nets.filter((network) => met.has(network.id));
  metNetworks.forEach((network) => {
    network.points.forEach((p) => points.push(p));
    const bySegment = splits.get(network.id);
    network.segments.forEach((segment) => {
      const cuts = bySegment?.get(segment);
      if (!cuts) {
        pushSegment(segment.a, segment.b, segment.via);
        return;
      }
      cuts.sort((c1, c2) => c1.t - c2.t);
      let from = segment.a;
      cuts.forEach(({ index }) => {
        pushSegment(from, nodeIds[index]);
        from = nodeIds[index];
      });
      pushSegment(from, segment.b);
    });
  });
  const known = new Set(points.map((p) => p.id));
  nodes.forEach((node, index) => {
    const id = nodeIds[index];
    if (known.has(id)) return;
    known.add(id);
    points.push({ id, x: node.x, y: node.y, isNew: true });
  });
  drawSegments.forEach((s) =>
    pushSegment(
      nodeIds[s.a],
      nodeIds[s.b],
      s.via == null ? undefined : nodeIds[s.via]
    )
  );

  return { networkIds: metNetworks.map((n) => n.id), points, segments };
}
