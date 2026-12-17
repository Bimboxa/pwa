const getEdgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

// The faces of a double-click on a face, with the edges bounding them: the
// seed face — plus the other faces of `groupFaceIndices` when the seed is one
// of them (the facets of a smooth surface the click selected as one) — and
// their BORDER edges, the ones used by a single face of the group. A lone
// face gives all its edges (contour + holes); the facets of a curved sheet
// give its rim, not the joints between facets.
//
//   facesEdges: [{ faceIndex, edges: [[a, b], …] }] (getMesh3dFacesEdges, or
//     the face meshes of the displayed object — hidden faces left out)
//   → { faceIndices: [i, …], edges: [[a, b], …] }   (a < b, unique)
//
// The seed face comes first; an unknown seed gives empty lists.
//
// Pure (no three.js): replayable from node scripts.
export default function getMesh3dFacesBorderParts(
  facesEdges,
  seedFaceIndex,
  groupFaceIndices
) {
  const byIndex = new Map();
  for (const entry of facesEdges ?? []) {
    if (Number.isInteger(entry?.faceIndex)) byIndex.set(entry.faceIndex, entry);
  }
  if (!byIndex.has(seedFaceIndex)) return { faceIndices: [], edges: [] };

  const group = groupFaceIndices?.includes(seedFaceIndex)
    ? groupFaceIndices.filter((index) => byIndex.has(index))
    : [];
  const faceIndices = [...new Set([seedFaceIndex, ...group])];

  const countByKey = new Map();
  const edgeByKey = new Map();
  for (const faceIndex of faceIndices) {
    const faceKeys = new Set();
    for (const [a, b] of byIndex.get(faceIndex).edges ?? []) {
      const key = getEdgeKey(a, b);
      if (faceKeys.has(key)) continue;
      faceKeys.add(key);
      countByKey.set(key, (countByKey.get(key) ?? 0) + 1);
      if (!edgeByKey.has(key)) edgeByKey.set(key, a < b ? [a, b] : [b, a]);
    }
  }
  const edges = [];
  for (const [key, edge] of edgeByKey) {
    if (countByKey.get(key) === 1) edges.push(edge);
  }
  return { faceIndices, edges };
}
