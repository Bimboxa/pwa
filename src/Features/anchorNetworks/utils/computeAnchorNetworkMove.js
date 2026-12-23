// Which points follow the point `index` of a network when it is dragged,
// from the LOCKED points (`point.locked`) of the chain:
// - "AFTER" (default): the points before stay, the points after follow —
//   no locked point at all, or locked points before the dragged one only;
// - "BEFORE": locked points after the dragged one only — the points after
//   stay, the points before follow;
// - "NONE": locked points on both sides — the dragged point moves alone.
// The lock of the dragged point itself is not read.
export function getAnchorNetworkMovingSide(points, index) {
  const lockedBefore = points?.some((p, i) => i < index && p?.locked);
  const lockedAfter = points?.some((p, i) => i > index && p?.locked);
  if (lockedBefore && lockedAfter) return "NONE";
  return lockedAfter ? "BEFORE" : "AFTER";
}

// Indexes of the points moved by a drag of the point `index` (itself
// included).
export function getAnchorNetworkMovingIndexes(points, index) {
  const side = getAnchorNetworkMovingSide(points, index);
  const indexes = new Set();
  (points ?? []).forEach((_, i) => {
    if (
      i === index ||
      (side === "AFTER" && i > index) ||
      (side === "BEFORE" && i < index)
    ) {
      indexes.add(i);
    }
  });
  return indexes;
}

// Rigid-arm move of the point `index` of a network to `target` ({x, y}, same
// frame as `points`):
// - the points of the fixed side (getAnchorNetworkMovingSide) do not move;
// - the point `index` goes to `target`;
// - the points of the moving side form a rigid block: translated with the
//   point and turned around it by the angle the segment (neighbour of the
//   fixed side → index) turned by.
// Without a neighbour on the fixed side (end of the chain) the block is only
// translated.
// Returns a new array (same objects for the untouched points).
export default function computeAnchorNetworkMove({ points, index, target }) {
  const moved = points?.[index];
  if (!moved || !Number.isFinite(target?.x) || !Number.isFinite(target?.y)) {
    return points ?? [];
  }
  const side = getAnchorNetworkMovingSide(points, index);
  const moving = getAnchorNetworkMovingIndexes(points, index);

  let cos = 1;
  let sin = 0;
  const pivot = side === "BEFORE" ? points[index + 1] : points[index - 1];
  if (pivot && side !== "NONE") {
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
