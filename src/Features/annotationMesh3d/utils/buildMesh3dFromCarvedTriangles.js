import coalesceCoplanarFaces from "../../threedMesh/utils/coalesceCoplanarFaces.js";
import groupTrianglesByPlane, {
  toSoupTriangle,
} from "../../threedMesh/utils/groupTrianglesByPlane.js";

import { buildMesh3dFromPlanarFaces } from "./buildMesh3dFromTriangles.js";
import { WELD_PRECISION_M } from "./mesh3dConstants.js";

// Triangle soup of a CSG-carved solid -> mesh of planar polygon faces (LOCAL
// form), for the « Soustraire définitivement » bake.
//
// buildMesh3dFromTriangles cannot read a CSG output: three-bvh-csg leaves
// T-junctions between the coplanar triangles of a same face (they share
// partial edges only), so its edge-connected components would split one face
// into many fragments. Here every triangle is its own face and the coplanar
// same-facing triangles are unioned in 2D by coalesceCoplanarFaces (scale-aware
// snap + T-junction repair, built for float32 CSG positions); the welding and
// the cross-face T-junction splice are then the shared second half of
// buildMesh3dFromTriangles.
//
// The triangles are grouped by plane before the union (groupTrianglesByPlane,
// shared with the carved edge lines): the first-come grouping of
// coalesceCoplanarFaces is defeated by the slivers of a CSG soup.
//
// The union snaps the corners of each plane group on its OWN 2D grid (up to
// 0.1 mm on a large solid: the grid follows the largest coordinate), so the
// copies of a corner shared by several faces drift apart — past the reach of
// the weld on a solid of some 20 m and more, whose mesh then never reads as
// closed. Each corner is therefore put back on the soup vertex it comes from
// (restoreSoupVertices): shared corners are the same point again.
//
// Pure (no three.js). positions: flat xyz array; index: triangle index or
// null (soup). Returns { vertices, faces } or null.

const MIN_TRIANGLE_AREA2 = 1e-10;

// How far the union may move a corner off its soup vertex: the diagonal of
// its largest snap cell, plus the flattening on the plane of the group.
const RESTORE_REACH_M = 2 * WELD_PRECISION_M;

// Puts the corners of `faces` back on the vertices of the soup, in place.
// The soup vertices closer than the weld precision count as one (the first
// seen), so that float32 twins do not come back as two corners. A corner
// without a soup vertex within reach (born from the union) is left as it is.
function restoreSoupVertices(faces, triangles) {
  const cell = RESTORE_REACH_M;
  const cellOf = (value) => Math.floor(value / cell);
  const buckets = new Map();
  const findNearest = (p, reach) => {
    const cx = cellOf(p.x);
    const cy = cellOf(p.y);
    const cz = cellOf(p.z);
    let best = null;
    let bestSq = reach * reach;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = buckets.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!bucket) continue;
          for (const v of bucket) {
            const dSq = (v.x - p.x) ** 2 + (v.y - p.y) ** 2 + (v.z - p.z) ** 2;
            if (dSq <= bestSq) {
              bestSq = dSq;
              best = v;
            }
          }
        }
      }
    }
    return best;
  };
  for (const triangle of triangles) {
    for (const p of triangle.contour) {
      if (findNearest(p, WELD_PRECISION_M)) continue;
      const key = `${cellOf(p.x)},${cellOf(p.y)},${cellOf(p.z)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push({ x: p.x, y: p.y, z: p.z });
    }
  }
  const restore = (p) => {
    const v = findNearest(p, RESTORE_REACH_M);
    return v ? { ...p, x: v.x, y: v.y, z: v.z } : p;
  };
  for (const face of faces) {
    face.contour = face.contour.map(restore);
    if (face.holes) face.holes = face.holes.map((hole) => hole.map(restore));
  }
  return faces;
}

export default function buildMesh3dFromCarvedTriangles({
  positions,
  index = null,
}) {
  if (!positions?.length) return null;
  const triCount = (index ? index.length : positions.length / 3) / 3;
  const vertIndex = index ? (t, c) => index[3 * t + c] : (t, c) => 3 * t + c;
  const getPos = (vi) => ({
    x: positions[3 * vi],
    y: positions[3 * vi + 1],
    z: positions[3 * vi + 2],
  });

  const triangles = [];
  for (let t = 0; t < triCount; t++) {
    const a = getPos(vertIndex(t, 0));
    const b = getPos(vertIndex(t, 1));
    const c = getPos(vertIndex(t, 2));
    // Slivers are frequent in a CSG output: no area, no face.
    const triangle = toSoupTriangle(a, b, c, MIN_TRIANGLE_AREA2);
    if (triangle) triangles.push(triangle);
  }
  if (!triangles.length) return null;

  const faces = groupTrianglesByPlane(triangles)
    .flatMap((group) => coalesceCoplanarFaces(group.faces))
    .filter((face) => face?.contour?.length >= 3);
  return buildMesh3dFromPlanarFaces(restoreSoupVertices(faces, triangles));
}
