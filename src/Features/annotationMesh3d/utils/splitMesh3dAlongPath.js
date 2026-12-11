import { projectPointTo2d } from "../../threedMesh/utils/planeProjection.js";
import snapPathOntoMesh3dFace, {
  SNAP_OUTLINE_TOL_M,
  SNAP_PLANE_TOL_M,
} from "../../threedFaceCut/utils/snapPathOntoMesh3dFace.js";

import locatePathOnMesh3d from "./locatePathOnMesh3d.js";
import { ON_BOUNDARY_TOL_M, ON_PLANE_TOL_M } from "./mesh3dConstants.js";
import { classifyPointOnFace, getFace2d } from "./mesh3dFace2d.js";
import { getDistanceToFacePlane, getFaceNormal } from "./mesh3dTopology.js";
import { splitMesh3dFaceDetailed } from "./splitMesh3dFace.js";

// Splits the faces of a mesh along a path drawn over SEVERAL of them (the
// « Crayon » line going from a face to the next across their shared edge):
// every segment becomes an edge of the mesh, which stays one mesh.
//
// The path is walked in stretches — the longest run of consecutive segments
// one face carries — applied one after the other on the mesh as it gets
// split (splitMesh3dFaceDetailed). All or nothing:
// - a segment no face carries fails the whole path, unless it runs along an
//   existing edge (already an edge: skipped);
// - a stretch must start and end on the boundary of its face: a path end
//   left inside a face (dangling) fails the whole path — a mesh stores no
//   free edge;
// - at least one stretch must cut a face.
// A closed path lying on one face is the single-face split (a loop strictly
// inside → a new face and a hole).
//
// points: [{x, y, z}] local meters. closed: the path loops back to its first
// point. snap: the path may have been drawn on the shrunk display of the
// mesh (up to 10 mm away) — each stretch is then moved onto its face
// (snapPathOntoMesh3dFace; rayDir: the view ray, local frame).
// Returns { mesh } or null.
//
// Pure: node-testable.
export default function splitMesh3dAlongPath(
  mesh,
  points,
  { closed = false, snap = false, rayDir = null } = {}
) {
  if (!mesh?.faces?.length || !points || points.length < 2) return null;
  const options = { snap, rayDir };

  if (!closed) return splitAlongOpenPath(mesh, points, options);

  const onOneFace = locateStretch(mesh, points, { ...options, closed: true });
  if (onOneFace) {
    const split = splitMesh3dFaceDetailed(mesh, onOneFace.points, {
      closed: true,
      faceIndices: [onOneFace.faceIndex],
    });
    return split ? { mesh: split.mesh } : null;
  }

  // Over several faces: walked as an open path from one of its points lying
  // on a shared edge (any other start leaves a stretch dangling).
  for (let start = 0; start < points.length; start++) {
    const sequence = [
      ...points.slice(start),
      ...points.slice(0, start),
      points[start],
    ];
    const split = splitAlongOpenPath(mesh, sequence, options);
    if (split) return split;
  }
  return null;
}

function splitAlongOpenPath(mesh, sequence, options) {
  let next = mesh;
  let changed = false;
  let index = 0;
  // Start of the stretch being walked: the path point, or the junction as
  // the previous stretch left it on the shared edge.
  let current = sequence[0];

  while (index < sequence.length - 1) {
    // Longest stretch from `current` one face carries. Not monotonic: a
    // first segment along an edge is carried by no face on its own.
    let best = null;
    for (let end = index + 1; end < sequence.length; end++) {
      const stretch = [current, ...sequence.slice(index + 1, end + 1)];
      const located = locateStretch(next, stretch, options);
      if (located) best = { ...located, end };
    }

    if (!best) {
      const to = sequence[index + 1];
      if (!isAlongExistingEdge(next, current, to, options)) return null;
      index += 1;
      current = to;
      continue;
    }

    const face = next.faces[best.faceIndex];
    const face2d = getFace2d(next.vertices, face);
    const isOnBoundary = (point) => {
      const { kind } = classifyPointOnFace(
        face2d,
        face,
        projectPointTo2d(point, face2d.basis)
      );
      return kind === "VERTEX" || kind === "EDGE";
    };
    const last = best.points[best.points.length - 1];
    if (!isOnBoundary(best.points[0]) || !isOnBoundary(last)) return null;

    const split = splitMesh3dFaceDetailed(next, best.points, {
      faceIndices: [best.faceIndex],
    });
    if (!split) return null;
    next = split.mesh;
    changed = true;
    index = best.end;
    current = last;
  }
  return changed ? { mesh: next } : null;
}

// The face carrying a stretch of the path, with the stretch as it lies on it
// (moved onto the face when `snap`): { faceIndex, points } or null.
function locateStretch(
  mesh,
  stretch,
  { closed = false, snap = false, rayDir = null }
) {
  const faceIndex = locatePathOnMesh3d(mesh, stretch, { closed });
  if (faceIndex >= 0) return { faceIndex, points: stretch };
  if (!snap) return null;
  return snapPathOntoMesh3dFace(mesh, stretch, { closed, rayDir });
}

// True when the segment a → b runs along an edge of the mesh: both ends and
// its midpoint on the boundary of one face.
function isAlongExistingEdge(mesh, a, b, { snap = false }) {
  const planeTol = snap ? SNAP_PLANE_TOL_M : ON_PLANE_TOL_M;
  const boundaryTol = snap ? SNAP_OUTLINE_TOL_M : ON_BOUNDARY_TOL_M;
  const probes = [
    a,
    b,
    { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 },
  ];
  return mesh.faces.some((face) => {
    if (!(face?.loop?.length >= 3)) return false;
    const normal = getFaceNormal(mesh.vertices, face);
    if (
      probes.some(
        (p) =>
          Math.abs(getDistanceToFacePlane(mesh.vertices, face, p, normal)) >
          planeTol
      )
    ) {
      return false;
    }
    const face2d = getFace2d(mesh.vertices, face);
    return probes.every((p) => {
      const { kind } = classifyPointOnFace(
        face2d,
        face,
        projectPointTo2d(p, face2d.basis),
        boundaryTol
      );
      return kind === "VERTEX" || kind === "EDGE";
    });
  });
}
