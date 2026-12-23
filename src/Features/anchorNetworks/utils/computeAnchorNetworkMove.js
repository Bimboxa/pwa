import { getAnchorNetworkAdjacency } from "./anchorNetworkGraph.js";

// Chain fallback: without `segments`, the points are linked in order.
function resolveAdjacency(points, segments) {
  if (segments) return getAnchorNetworkAdjacency(points, segments);
  return (points ?? []).map((_, i) => {
    const set = new Set();
    if (i > 0) set.add(i - 1);
    if (i + 1 < points.length) set.add(i + 1);
    return set;
  });
}

// What a drag of the point `index` moves. Taking the dragged point out cuts
// the network into branches (connected parts):
// - a branch holding a LOCKED point (`point.locked`) stays;
// - the other branches follow the dragged point.
// Without any locked point, the first point of the network acts as the
// locked one. The lock of the dragged point itself is not read.
// Returns { moving: Set<index> (dragged point included), pivot: index | null }
// — `pivot`: the neighbour of the dragged point in a branch that stays, when
// there is exactly one (the moving branches then turn around it).
export function getAnchorNetworkMoveSetup(points, index, segments) {
  const moving = new Set();
  if (!points?.[index]) return { moving, pivot: null };
  moving.add(index);
  const adjacency = resolveAdjacency(points, segments);
  const hasLock = points.some((p, i) => i !== index && p?.locked);
  const isAnchor = (i) => (hasLock ? Boolean(points[i]?.locked) : i === 0);

  const seen = new Set([index]);
  const fixed = new Set();
  points.forEach((_, start) => {
    if (seen.has(start)) return;
    const branch = [];
    const queue = [start];
    seen.add(start);
    while (queue.length > 0) {
      const i = queue.pop();
      branch.push(i);
      adjacency[i].forEach((j) => {
        if (seen.has(j)) return;
        seen.add(j);
        queue.push(j);
      });
    }
    const stays = branch.some(isAnchor);
    branch.forEach((i) => (stays ? fixed : moving).add(i));
  });

  const fixedNeighbours = [...adjacency[index]].filter((i) => fixed.has(i));
  return {
    moving,
    pivot: fixedNeighbours.length === 1 ? fixedNeighbours[0] : null,
  };
}

// Indexes of the points moved by a drag of the point `index` (itself
// included).
export function getAnchorNetworkMovingIndexes(points, index, segments) {
  return getAnchorNetworkMoveSetup(points, index, segments).moving;
}

// Rigid-arm move of the point `index` of a network to `target` ({x, y}, same
// frame as `points`):
// - the points of the branches that stay (getAnchorNetworkMoveSetup) do not
//   move;
// - the point `index` goes to `target`;
// - the points of the other branches form a rigid block: translated with the
//   point and turned around it by the angle the segment (pivot → index)
//   turned by.
// Without a single pivot (end of a branch, junction of several fixed
// branches) the block is only translated.
// `segments`: [{ a, b, via? }] (point ids) — omitted: the points are a chain.
// Returns a new array (same objects for the untouched points).
export default function computeAnchorNetworkMove({
  points,
  segments,
  index,
  target,
}) {
  const moved = points?.[index];
  if (!moved || !Number.isFinite(target?.x) || !Number.isFinite(target?.y)) {
    return points ?? [];
  }
  const { moving, pivot: pivotIndex } = getAnchorNetworkMoveSetup(
    points,
    index,
    segments
  );

  let cos = 1;
  let sin = 0;
  const pivot = pivotIndex === null ? null : points[pivotIndex];
  if (pivot && moving.size > 1) {
    const ax = moved.x - pivot.x;
    const ay = moved.y - pivot.y;
    const bx = target.x - pivot.x;
    const by = target.y - pivot.y;
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    // A zero-length arm has no direction: pure translation.
    if (la > 1e-9 && lb > 1e-9) {
      cos = (ax * bx + ay * by) / (la * lb);
      sin = (ax * by - ay * bx) / (la * lb);
    }
  }

  return points.map((p, i) => {
    if (!moving.has(i)) return p;
    if (i === index) return { ...p, x: target.x, y: target.y };
    const dx = p.x - moved.x;
    const dy = p.y - moved.y;
    return {
      ...p,
      x: target.x + dx * cos - dy * sin,
      y: target.y + dx * sin + dy * cos,
    };
  });
}
