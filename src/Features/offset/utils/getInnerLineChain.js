// Inner lines of a RESOLVED surface (annotation.innerLines: {id, points:
// [{pointId}, {pointId}]}, their points among points ∪ innerPoints ∪ the
// openings' points) as segments in the pixel frame, and the CHAIN an inner
// line belongs to — what the « Offset » command picks with the edge scopes
// « continuous » / « annotation ».
//
// A chain runs through the inner points shared by exactly two inner lines:
// the loop a contour offset leaves inside a surface is one closed chain, a
// line drawn across a surface stops at the contour.
//
// Pure: node-testable, relative imports only.

function getPointsById(annotation) {
  const byId = new Map();
  const push = (point) => {
    if (point?.id && Number.isFinite(point.x) && Number.isFinite(point.y)) {
      byId.set(point.id, point);
    }
  };
  (annotation?.points ?? []).forEach(push);
  (annotation?.cuts ?? []).forEach((cut) => (cut?.points ?? []).forEach(push));
  (annotation?.innerPoints ?? []).forEach(push);
  return byId;
}

/**
 * @returns {Array<{index: number, idA: string, idB: string, a: {x, y},
 *   b: {x, y}}>} index: position in annotation.innerLines
 */
export function getInnerLineSegments(annotation) {
  const byId = getPointsById(annotation);
  const segments = [];
  (annotation?.innerLines ?? []).forEach((line, index) => {
    const idA = line?.points?.[0]?.pointId;
    const idB = line?.points?.[1]?.pointId;
    const a = byId.get(idA);
    const b = byId.get(idB);
    if (!a || !b || idA === idB) return;
    segments.push({
      index,
      idA,
      idB,
      a: { x: a.x, y: a.y },
      b: { x: b.x, y: b.y },
    });
  });
  return segments;
}

/**
 * @param {object} annotation - resolved surface
 * @param {number} lineIndex - index of the picked line in innerLines
 * @returns {{points: Array<{x, y}>, closed: boolean, lineIndexes: number[]}
 *   | null} the chain, travelled in the direction of the picked line
 *   (a → b); closed: the first point is not repeated
 */
export default function getInnerLineChain(annotation, lineIndex) {
  const segments = getInnerLineSegments(annotation);
  const start = segments.find((segment) => segment.index === lineIndex);
  if (!start) return null;
  const innerIds = new Set(
    (annotation?.innerPoints ?? []).map((point) => point?.id)
  );
  const byPoint = new Map();
  for (const segment of segments) {
    for (const id of [segment.idA, segment.idB]) {
      if (!byPoint.has(id)) byPoint.set(id, []);
      byPoint.get(id).push(segment);
    }
  }
  const used = new Set([start.index]);
  // Walks from `fromId` away from `segment`; the points met, in order.
  const walk = (segment, fromId, stopId) => {
    const points = [];
    let current = segment;
    let id = fromId;
    for (;;) {
      if (!innerIds.has(id)) break;
      const around = byPoint.get(id) ?? [];
      if (around.length !== 2) break;
      const next = around[0] === current ? around[1] : around[0];
      if (used.has(next.index)) break;
      used.add(next.index);
      const isForward = next.idA === id;
      id = isForward ? next.idB : next.idA;
      current = next;
      if (id === stopId) return { points, closed: true };
      points.push(isForward ? next.b : next.a);
    }
    return { points, closed: false };
  };
  const forward = walk(start, start.idB, start.idA);
  if (forward.closed) {
    return {
      points: [start.a, start.b, ...forward.points],
      closed: true,
      lineIndexes: [...used],
    };
  }
  const backward = walk(start, start.idA, start.idB);
  return {
    points: [...backward.points.reverse(), start.a, start.b, ...forward.points],
    closed: false,
    lineIndexes: [...used],
  };
}
