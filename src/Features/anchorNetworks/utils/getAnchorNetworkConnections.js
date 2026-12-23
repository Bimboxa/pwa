import { ANCHOR_CONNECTION_TOLERANCE_PX } from "../constants/anchorNetworks.js";

// Stored vertices of an annotation (contour + cuts), each with its db.points
// id and its position in the pixel frame of the base map.
function forEachVertex(annotation, callback) {
  (annotation?.points ?? []).forEach((p) => callback(p));
  (annotation?.cuts ?? []).forEach((cut) =>
    (cut?.points ?? []).forEach((p) => callback(p))
  );
}

// The annotation vertices connected to the points of a network: those lying
// on a network point (within `tolerance`, px of the base map).
// `points`: [{x, y, anchored}] (px), `annotations`: resolved annotations (px).
// Returns [{ pointId, annotationId, index }] — `index` of the network point;
// a vertex shared by several annotations comes once per annotation.
// `anchoredOnly` (default) skips the points whose anchoring is off.
export default function getAnchorNetworkConnections({
  points,
  annotations,
  tolerance = ANCHOR_CONNECTION_TOLERANCE_PX,
  anchoredOnly = true,
}) {
  const connections = [];
  if (!points?.length || !annotations?.length) return connections;
  const candidates = points
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => !anchoredOnly || p.anchored !== false);
  if (candidates.length === 0) return connections;

  annotations.forEach((annotation) => {
    forEachVertex(annotation, (vertex) => {
      if (!vertex?.id) return;
      if (!Number.isFinite(vertex.x) || !Number.isFinite(vertex.y)) return;
      const hit = candidates.find(
        ({ p }) => Math.hypot(p.x - vertex.x, p.y - vertex.y) <= tolerance
      );
      if (!hit) return;
      connections.push({
        pointId: vertex.id,
        annotationId: annotation.id,
        index: hit.index,
      });
    });
  });
  return connections;
}

// Ids of the annotations connected to at least one of the `networks`
// ([{ points: [{x, y, anchored}] }], px).
export function getConnectedAnnotationIds({
  networks,
  annotations,
  tolerance,
}) {
  const ids = new Set();
  (networks ?? []).forEach((network) => {
    getAnchorNetworkConnections({
      points: network.points,
      annotations,
      tolerance,
    }).forEach((c) => ids.add(c.annotationId));
  });
  return ids;
}

// New positions of the connected vertices after a network move:
// { [pointId]: {x, y} } — each vertex lands on the new position of its
// network point. Vertices of the points that did not move are left out.
export function getConnectedPointMoves({ before, after, connections }) {
  const moves = {};
  (connections ?? []).forEach(({ pointId, index }) => {
    const from = before?.[index];
    const to = after?.[index];
    if (!from || !to) return;
    if (Math.hypot(to.x - from.x, to.y - from.y) < 1e-9) return;
    moves[pointId] = { x: to.x, y: to.y };
  });
  return moves;
}
