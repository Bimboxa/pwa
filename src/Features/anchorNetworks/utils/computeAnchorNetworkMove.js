// Rigid-arm move of the point `index` of a network to `target` ({x, y}, same
// frame as `points`):
// - the points before `index` do not move;
// - the point `index` goes to `target`;
// - the points after it form a rigid block: translated with the point and
//   turned around it by the angle the segment (index - 1 → index) turned by.
// The first point has no segment before it: the whole network is translated.
// Returns a new array (same objects for the untouched points).
export default function computeAnchorNetworkMove({ points, index, target }) {
  const moved = points?.[index];
  if (!moved || !Number.isFinite(target?.x) || !Number.isFinite(target?.y)) {
    return points ?? [];
  }

  let cos = 1;
  let sin = 0;
  const pivot = points[index - 1];
  if (pivot) {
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
    if (i < index) return p;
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
