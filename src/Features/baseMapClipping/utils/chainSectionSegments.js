// Chains the loose 2D segments of a plane section (one per crossed triangle)
// into polylines.
//
// - The ends closer than `weldTol` are welded on one node; a segment seen
//   twice (two coincident faces) is kept once.
// - A chain runs from a node that is not a plain pass-through (a free end or
//   a junction of 3+ segments) to the next one; the loops left are closed
//   polylines.
// - The junctions carry a `joint` index: buildVectorizedSectionRows writes
//   one shared db point for the ends welded there.
// - The vertices aligned with their two neighbours (within `alignTol`) are
//   dropped: a flat face cut across many triangles is one segment.
//
// segments: [{a: {x, y}, b: {x, y}}] (metres).
// → [{points: [{x, y, joint?}], closed}]
export default function chainSectionSegments(
  segments,
  { weldTol = 1e-3, alignTol = 2e-4 } = {}
) {
  const nodes = []; // {x, y, edges: Set<nodeIndex>}
  const cells = new Map();
  const cellOf = (v) => Math.floor(v / weldTol);

  const getNode = (p) => {
    const cx = cellOf(p.x);
    const cy = cellOf(p.y);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = cells.get(`${cx + dx}:${cy + dy}`);
        if (!bucket) continue;
        for (const index of bucket) {
          const node = nodes[index];
          if (Math.hypot(node.x - p.x, node.y - p.y) <= weldTol) return index;
        }
      }
    }
    const index = nodes.length;
    nodes.push({ x: p.x, y: p.y, edges: new Set() });
    const key = `${cx}:${cy}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(index);
    return index;
  };

  (segments || []).forEach(({ a, b }) => {
    const i = getNode(a);
    const j = getNode(b);
    if (i === j) return;
    nodes[i].edges.add(j);
    nodes[j].edges.add(i);
  });

  const used = new Set();
  const edgeKey = (i, j) => (i < j ? `${i}:${j}` : `${j}:${i}`);
  const isPassThrough = (i) => nodes[i].edges.size === 2;

  let jointCount = 0;
  const jointByNode = new Map();
  const toPoint = (i) => {
    const node = nodes[i];
    const point = { x: node.x, y: node.y };
    if (node.edges.size > 2) {
      if (!jointByNode.has(i)) jointByNode.set(i, jointCount++);
      point.joint = jointByNode.get(i);
    }
    return point;
  };

  // Follows the chain leaving `start` through `next` until a node that is not
  // a pass-through (or back to the start: a loop).
  const walk = (start, next) => {
    const chain = [start];
    let previous = start;
    let current = next;
    used.add(edgeKey(previous, current));
    while (true) {
      chain.push(current);
      if (current === start || !isPassThrough(current)) break;
      const following = [...nodes[current].edges].find(
        (n) => n !== previous && !used.has(edgeKey(current, n))
      );
      if (following === undefined) break;
      used.add(edgeKey(current, following));
      previous = current;
      current = following;
    }
    return chain;
  };

  const polylines = [];
  const pushChain = (chain) => {
    const closed = chain.length > 3 && chain[0] === chain[chain.length - 1];
    const indices = closed ? chain.slice(0, -1) : chain;
    const points = simplifyAligned(indices.map(toPoint), closed, alignTol);
    if (points.length >= 2) polylines.push({ points, closed });
  };

  // open chains and chains between junctions first, then the pure loops
  nodes.forEach((node, i) => {
    if (isPassThrough(i)) return;
    node.edges.forEach((j) => {
      if (!used.has(edgeKey(i, j))) pushChain(walk(i, j));
    });
  });
  nodes.forEach((node, i) => {
    node.edges.forEach((j) => {
      if (!used.has(edgeKey(i, j))) pushChain(walk(i, j));
    });
  });
  return polylines;
}

// Drops the vertices lying on the line of their two neighbours (never a
// junction, never the ends of an open chain).
function simplifyAligned(points, closed, tol) {
  let current = points;
  let changed = true;
  while (changed) {
    changed = false;
    const n = current.length;
    if (n <= (closed ? 3 : 2)) break;
    const kept = [];
    for (let i = 0; i < n; i++) {
      const p = current[i];
      const isEnd = !closed && (i === 0 || i === n - 1);
      if (isEnd || p.joint !== undefined) {
        kept.push(p);
        continue;
      }
      const a = kept.length ? kept[kept.length - 1] : current[(i - 1 + n) % n];
      const b = current[(i + 1) % n];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const offset =
        length > 0
          ? Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) /
            length
          : Math.hypot(p.x - a.x, p.y - a.y);
      // between its neighbours, not a spike back on the same line
      const dot = (p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y);
      if (offset <= tol && dot >= 0) changed = true;
      else kept.push(p);
    }
    current = kept;
  }
  return current;
}
