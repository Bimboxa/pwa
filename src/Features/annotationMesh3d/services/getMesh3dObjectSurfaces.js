import { Vector3 } from "three";

import { isMesh3dSeamHidden } from "Features/threedEditor/js/utilsAnnotationsManager/applyMesh3dEdgeThreshold";

import getMesh3dEdgeChain, {
  getEdgesByVertex,
} from "../utils/getMesh3dEdgeChain";
import getMesh3dSmoothSurfaces, {
  getSmoothSeamKeys,
} from "../utils/getMesh3dSmoothSurfaces";

import { getMesh3dEdgeLines } from "./pickMesh3dEdge";

const getEdgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

// edge lines of a mesh annotation object → last result (one angle at a time).
// WeakMap: dropped with the object when AnnotationsManager rebuilds it.
const cache = new WeakMap();

// The smooth surfaces of a DISPLAYED mesh annotation object
// (buildMesh3dAnnotationObject), for the hover / click pick: the facets of a
// curved sheet that fold by no more than the « Sélection de face » angle are
// ONE surface (getMesh3dSmoothSurfaces) — the hover stipples it whole, its
// tooltip sums it and a click selects all its faces. Faces hidden with
// « Masquer l'annotation » are left out.
//
// Returns null when the object carries no mesh edge lines, else:
//
//   getSurface(faceIndex) → { id, faceIndices, faceMeshes, qties } | null
//     faceMeshes: the face meshes of the surface (siblings, one local frame);
//     qties: { surface (m²), length (m, outline of the surface) }
//   isEdgeInsideSurface(a, b) → the edge is a facet seam inside a surface AND
//     is not drawn (hidden by the "Wireframe" crease threshold, or the
//     wireframe is off): not a pickable edge. A seam the wireframe draws
//     stays one.
//   getEdgeChain(a, b) → { id, edges: [[a, b], …], length (m),
//     worldPositions: flat xyz pairs } | null
//     the continuous edge the picked piece belongs to (getMesh3dEdgeChain):
//     the rim of a curved surface, cut into one piece per facet, is ONE edge
//     — the pieces separating the same two surfaces, up to a real corner.
//     id: the smallest edge index of the chain.
export default function getMesh3dObjectSurfaces(annoObject, angleDeg) {
  const lines = getMesh3dEdgeLines(annoObject);
  if (!lines) return null;
  const cached = cache.get(lines);
  if (cached?.angleDeg === angleDeg) return cached.result;

  const { mesh3dEdges, mesh3dEdgeFolds, mesh3dEdgePositions } = lines.userData;

  const meshByFace = new Map();
  const facesEdges = [];
  annoObject.traverse((child) => {
    const index = child.userData?.mesh3dFaceIndex;
    if (!child.isMesh || !Number.isInteger(index)) return;
    if (child.userData.mesh3dFaceHidden) return;
    meshByFace.set(index, child);
    facesEdges.push({
      faceIndex: index,
      edges: child.userData.mesh3dFaceEdges ?? [],
    });
  });

  const seamKeys = getSmoothSeamKeys(mesh3dEdges, mesh3dEdgeFolds, angleDeg);
  const surfaceOfFace = getMesh3dSmoothSurfaces(facesEdges, seamKeys);

  const edgeByKey = new Map(); // key → { foldDeg, length }
  mesh3dEdges.forEach(([a, b], i) => {
    const p = mesh3dEdgePositions;
    edgeByKey.set(getEdgeKey(a, b), {
      foldDeg: mesh3dEdgeFolds?.[i] ?? null,
      length: Math.hypot(
        p[6 * i + 3] - p[6 * i],
        p[6 * i + 4] - p[6 * i + 1],
        p[6 * i + 5] - p[6 * i + 2]
      ),
    });
  });

  const details = new Map(); // surface → { faceMeshes, qties }
  const getSurface = (faceIndex) => {
    const surface = surfaceOfFace.get(faceIndex);
    if (!surface) return null;
    let detail = details.get(surface);
    if (!detail) {
      const faceMeshes = surface.faceIndices.map((i) => meshByFace.get(i));
      let area = 0;
      for (const faceMesh of faceMeshes) {
        area += faceMesh.userData.mesh3dFaceInfo?.surface ?? 0;
      }
      let length = 0;
      for (const [a, b] of surface.borderEdges) {
        length += edgeByKey.get(getEdgeKey(a, b))?.length ?? 0;
      }
      detail = { faceMeshes, qties: { surface: area, length } };
      details.set(surface, detail);
    }
    return { ...surface, ...detail };
  };

  const isEdgeInsideSurface = (a, b) => {
    const key = getEdgeKey(a, b);
    if (!seamKeys.has(key)) return false;
    // Read live: the wireframe settings change without a rebuild.
    if (!lines.visible) return true;
    return isMesh3dSeamHidden(
      edgeByKey.get(key)?.foldDeg,
      lines.userData.appliedThresholdDeg ?? 1
    );
  };

  // The two smooth surfaces each edge separates ("lo|hi" ids; one id: a
  // border, or a drawn seam inside a surface).
  const surfaceIdsByKey = new Map();
  for (const { faceIndex, edges } of facesEdges) {
    const id = surfaceOfFace.get(faceIndex)?.id;
    for (const [a, b] of edges) {
      const key = getEdgeKey(a, b);
      const ids = surfaceIdsByKey.get(key);
      if (ids) ids.push(id);
      else surfaceIdsByKey.set(key, [id]);
    }
  }
  const getGroupKey = (index) => {
    const [a, b] = mesh3dEdges[index];
    const ids = surfaceIdsByKey.get(getEdgeKey(a, b)) ?? [];
    return [...ids].sort((i, j) => i - j).join("|");
  };
  let indexByKey = null;
  let edgesByVertex = null;
  const getEdgeChain = (a, b) => {
    if (!indexByKey) {
      indexByKey = new Map(
        mesh3dEdges.map(([va, vb], i) => [getEdgeKey(va, vb), i])
      );
      edgesByVertex = getEdgesByVertex(mesh3dEdges);
    }
    const seedIndex = indexByKey.get(getEdgeKey(a, b));
    if (seedIndex === undefined) return null;
    const indices = getMesh3dEdgeChain({
      edges: mesh3dEdges,
      positions: mesh3dEdgePositions,
      seedIndex,
      angleDeg,
      getGroupKey,
      isSkipped: (index) => isEdgeInsideSurface(...mesh3dEdges[index]),
      edgesByVertex,
    });
    lines.updateWorldMatrix(true, false);
    const point = new Vector3();
    const worldPositions = [];
    let length = 0;
    for (const index of indices) {
      length += edgeByKey.get(getEdgeKey(...mesh3dEdges[index]))?.length ?? 0;
      for (const offset of [0, 3]) {
        point
          .fromArray(mesh3dEdgePositions, 6 * index + offset)
          .applyMatrix4(lines.matrixWorld);
        worldPositions.push(point.x, point.y, point.z);
      }
    }
    return {
      id: Math.min(...indices),
      edges: indices.map((index) => mesh3dEdges[index]),
      length,
      worldPositions,
    };
  };

  const result = { getSurface, isEdgeInsideSurface, getEdgeChain };
  cache.set(lines, { angleDeg, result });
  return result;
}
