// The continuous edge an edge of a mesh belongs to (hover / click on an edge
// of a mesh annotation): the rim of a curved sheet is cut into one piece per
// facet — the chain is the whole rim, like the « continuous » edges of the
// « Pinceau ».
//
// From the seed, each end walks through the vertices where EXACTLY ONE other
// edge continues it:
// - same group (`getGroupKey`: the two smooth surfaces the edge separates —
//   a rim keeps its two surfaces all along);
// - turning by no more than `angleDeg` (the « Sélection de face » angle: a
//   real corner ends the edge);
// - not skipped (`isSkipped`: the hidden facet seams).
//
//   edges: [[a, b], …] vertex pairs
//   positions: flat coordinates, 6 per edge (a then b), same order
//   → edge indices in walk order (the seed included), [] for an unknown seed
//
// Pure (no three.js): replayable from node scripts.
export default function getMesh3dEdgeChain({
  edges,
  positions,
  seedIndex,
  angleDeg,
  getGroupKey = () => "",
  isSkipped = () => false,
  edgesByVertex = getEdgesByVertex(edges),
}) {
  if (!edges?.[seedIndex]) return [];
  const cosMin = Math.cos(
    (Math.min(Math.max(Number(angleDeg) || 0, 0), 89) * Math.PI) / 180
  );
  const groupKey = getGroupKey(seedIndex);

  // Unit direction of edge `index` leaving vertex `from`.
  const getDirection = (index, from) => {
    const o = edges[index][0] === from ? 0 : 3;
    const e = 3 - o;
    const dx = positions[6 * index + e] - positions[6 * index + o];
    const dy = positions[6 * index + e + 1] - positions[6 * index + o + 1];
    const dz = positions[6 * index + e + 2] - positions[6 * index + o + 2];
    const length = Math.hypot(dx, dy, dz);
    return length > 0 ? [dx / length, dy / length, dz / length] : null;
  };

  const seen = new Set([seedIndex]);
  const walk = (startVertex) => {
    const run = [];
    let current = seedIndex;
    let vertex = startVertex;
    for (;;) {
      const incoming = getDirection(
        current,
        edges[current][0] === vertex ? edges[current][1] : edges[current][0]
      );
      if (!incoming) break;
      let next = -1;
      let count = 0;
      for (const candidate of edgesByVertex.get(vertex) ?? []) {
        if (candidate === current || isSkipped(candidate)) continue;
        if (getGroupKey(candidate) !== groupKey) continue;
        const outgoing = getDirection(candidate, vertex);
        if (!outgoing) continue;
        const cos =
          incoming[0] * outgoing[0] +
          incoming[1] * outgoing[1] +
          incoming[2] * outgoing[2];
        if (cos < cosMin - 1e-9) continue;
        next = candidate;
        count += 1;
      }
      if (count !== 1 || seen.has(next)) break;
      seen.add(next);
      run.push(next);
      vertex = edges[next][0] === vertex ? edges[next][1] : edges[next][0];
      current = next;
    }
    return run;
  };

  const forward = walk(edges[seedIndex][1]);
  const backward = walk(edges[seedIndex][0]);
  return [...backward.reverse(), seedIndex, ...forward];
}

// vertex index → indices of the edges ending there.
export function getEdgesByVertex(edges) {
  const byVertex = new Map();
  (edges ?? []).forEach(([a, b], index) => {
    for (const vertex of [a, b]) {
      const list = byVertex.get(vertex);
      if (list) list.push(index);
      else byVertex.set(vertex, [index]);
    }
  });
  return byVertex;
}
