const getEdgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

// Under this fold (degrees) two faces are coplanar: their common edge is a
// drawn split of one flat face — a real edge, never a facet seam (same value
// as COPLANAR_SPLIT_DEG of applyMesh3dEdgeThreshold).
const SMOOTH_MIN_FOLD_DEG = 0.1;
const TIE_EPS_DEG = 1e-6;

// Is the edge a facet seam of a curved surface for the « Sélection de face »
// angle? Its two faces fold by more than a coplanar split and by no more than
// `angleDeg`. Never a border / non-manifold edge (foldDeg null).
export function isSmoothSeam(foldDeg, angleDeg) {
  if (foldDeg === null || foldDeg === undefined) return false;
  if (!(foldDeg > SMOOTH_MIN_FOLD_DEG)) return false;
  return foldDeg <= Number(angleDeg) + TIE_EPS_DEG;
}

// Keys ("lo_hi") of the facet seams among the edges of a mesh.
//
//   edges: [[a, b], …] vertex pairs, folds: [foldDeg | null, …] same order
//   (getMesh3dEdgeFolds, or userData.mesh3dEdges / mesh3dEdgeFolds of the
//   edge lines of a mesh annotation object).
export function getSmoothSeamKeys(edges, folds, angleDeg) {
  const keys = new Set();
  (edges ?? []).forEach(([a, b], i) => {
    if (isSmoothSeam(folds?.[i], angleDeg)) keys.add(getEdgeKey(a, b));
  });
  return keys;
}

// The smooth surfaces of a mesh: the faces joined through facet seams are ONE
// (curved) surface — what the hover highlights and a click selects, like the
// angle region of a regular annotation (getFaceRegion) and the curved part of
// the « Pinceau ». A coplanar split or a real fold stays a border.
//
//   facesEdges: [{ faceIndex, edges: [[a, b], …] }] (getMesh3dFacesEdges, or
//     the face meshes of the displayed object — hidden faces left out)
//   seamKeys: Set of edge keys (getSmoothSeamKeys)
//   → Map faceIndex → { id, faceIndices: [i, …], borderEdges: [[a, b], …] }
//
// id: the smallest face index of the surface. borderEdges: the edges carried
// by ONE face of the surface (its outline, holes included), a < b.
//
// Pure (no three.js): replayable from node scripts.
export default function getMesh3dSmoothSurfaces(facesEdges, seamKeys) {
  const byIndex = new Map();
  const facesBySeam = new Map();
  for (const entry of facesEdges ?? []) {
    if (!Number.isInteger(entry?.faceIndex)) continue;
    byIndex.set(entry.faceIndex, entry);
    for (const [a, b] of entry.edges ?? []) {
      const key = getEdgeKey(a, b);
      if (!seamKeys?.has(key)) continue;
      const list = facesBySeam.get(key);
      if (list) list.push(entry.faceIndex);
      else facesBySeam.set(key, [entry.faceIndex]);
    }
  }

  const surfaceOfFace = new Map();
  for (const seed of byIndex.keys()) {
    if (surfaceOfFace.has(seed)) continue;
    const surface = { id: seed, faceIndices: [], borderEdges: [] };
    const uses = new Map(); // edge key → { a, b, count }
    surfaceOfFace.set(seed, surface);
    const queue = [seed];
    while (queue.length) {
      const faceIndex = queue.shift();
      surface.faceIndices.push(faceIndex);
      if (faceIndex < surface.id) surface.id = faceIndex;
      for (const [a, b] of byIndex.get(faceIndex).edges ?? []) {
        const key = getEdgeKey(a, b);
        const use = uses.get(key);
        if (use) use.count += 1;
        else uses.set(key, { a: Math.min(a, b), b: Math.max(a, b), count: 1 });
        for (const neighbor of facesBySeam.get(key) ?? []) {
          if (surfaceOfFace.has(neighbor)) continue;
          surfaceOfFace.set(neighbor, surface);
          queue.push(neighbor);
        }
      }
    }
    for (const { a, b, count } of uses.values()) {
      if (count === 1) surface.borderEdges.push([a, b]);
    }
  }
  return surfaceOfFace;
}
