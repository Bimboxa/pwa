import { getValidInnerLines } from "Features/innerLines/utils/getInnerLineEdges";

// Points moved by a height drag in the 3D editor.
//
//   - annotation: the RESOLVED POLYGON (contour + inner points with offsets)
//   - items: the sub-selected elements [{ kind, pointIds }] — a vertex brings
//     its point, an edge both its ends
//
// A segment flagged isoHeight (contour segment or inner line) stays level:
// when one of its ends moves, the other follows (transitively).
//
// Returns Map<pointId, baseOffsetTop> (meters), empty when nothing resolves.
export default function getVertexDragTargets({ annotation, items }) {
  const baseById = new Map();
  for (const ref of [
    ...(annotation?.points || []),
    ...(annotation?.innerPoints || []),
  ]) {
    if (ref?.id && !baseById.has(ref.id)) {
      baseById.set(ref.id, Number(ref.offsetTop) || 0);
    }
  }

  // Level pairs: both ends share one height.
  const partners = new Map();
  const pair = (a, b) => {
    if (!a || !b || a === b) return;
    if (!partners.has(a)) partners.set(a, new Set());
    if (!partners.has(b)) partners.set(b, new Set());
    partners.get(a).add(b);
    partners.get(b).add(a);
  };
  const ring = annotation?.points || [];
  for (const idx of annotation?.isoHeightSegmentsIdx || []) {
    pair(ring[idx]?.id, ring[(idx + 1) % ring.length]?.id);
  }
  for (const line of getValidInnerLines(annotation)) {
    if (line.isoHeight) pair(line.points[0].pointId, line.points[1].pointId);
  }

  const targets = new Map();
  const queue = (items || []).flatMap((item) => item?.pointIds || []);
  while (queue.length) {
    const id = queue.pop();
    if (targets.has(id) || !baseById.has(id)) continue;
    targets.set(id, baseById.get(id));
    for (const other of partners.get(id) || []) queue.push(other);
  }
  return targets;
}
