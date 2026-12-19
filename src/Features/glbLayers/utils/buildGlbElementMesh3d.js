import buildMesh3dFromTriangles from "../../annotationMesh3d/utils/buildMesh3dFromTriangles.js";
import { getMesh3dSignedVolume } from "../../annotationMesh3d/utils/getMesh3dQties.js";
import isMesh3dClosed from "../../annotationMesh3d/utils/isMesh3dClosed.js";
import { reverseFace } from "../../annotationMesh3d/utils/mesh3dTopology.js";
import orientMesh3dFaces from "../../annotationMesh3d/utils/orientMesh3d.js";

import { GLB_ELEMENT_MAX_FACES } from "./glbLayersConstants.js";

// Maps from the glTF frame of a model (meters, y up) to the LOCAL frame of a
// base map (meters, z = plane normal): `(x, y, z) => [x, y, z]`.

// Model DROPPED on a base map: the centre of its footprint on `point` and its
// base at point.z — the pose of an OBJECT_3D (buildObject3DModelWrap), so the
// outcomes of the drop dialog land at the same place.
// glTF (x, y, z) -> local (x, -z, y): the Rx(+90°) of the OBJECT_3D wrapper.
// bbox: { min, max } of the model in its own frame.
export function getGlbDropToLocal(bbox, point) {
  const dx = point.x - (bbox.min.x + bbox.max.x) / 2;
  const dy = point.y + (bbox.min.z + bbox.max.z) / 2;
  const dz = (point.z || 0) - bbox.min.y;
  return (x, y, z) => [x + dx, -z + dy, y + dz];
}

// Model that IS the scene of a « Scène 3D » base map (scene3d.format "GLB"):
// the pose attachScene3dGlbToBaseMapGroup gives it, so the annotations lie
// exactly on the displayed model. Scan frame = glTF (x, -z, y), then
// local = R(-θ)·(scan − zone.center), the lowest point of the model on the
// plane (+ scene3d.offsetZ).
// scene3d: the field of the base map ({ zone: { center, rotationDeg, zMin },
// bbox, offsetZ }).
export function getGlbSceneToLocal(scene3d) {
  const zone = scene3d?.zone;
  if (!zone?.center) return null;
  const angle = (-(zone.rotationDeg || 0) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const [cx, cy] = zone.center;
  const dz =
    -(zone.zMin ?? scene3d.bbox?.min?.[2] ?? 0) +
    (Number(scene3d.offsetZ) || 0);
  return (x, y, z) => {
    const sx = x - cx;
    const sy = -z - cy;
    return [sx * cos - sy * sin, sx * sin + sy * cos, y + dz];
  };
}

// One element of a layered GLB -> the LOCAL mesh of its annotation
// ({ vertices: [{x, y, z}], faces: [{loop, holes}] }, absolute local z), or
// null when nothing can be built (degenerate triangles, more planar faces
// than GLB_ELEMENT_MAX_FACES).
//
// positions: triangle soup in the glTF frame (getGlbLayers). toLocal: one of
// the maps above (a rigid motion: the winding is kept). A watertight element comes out wound outward (it gets
// a volume); an open one is kept as it is, re-wound consistently when
// possible.
export default function buildGlbElementMesh3d({ positions, toLocal }) {
  if (!positions?.length || !toLocal) return null;
  const local = new Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const p = toLocal(positions[i], positions[i + 1], positions[i + 2]);
    local[i] = p[0];
    local[i + 1] = p[1];
    local[i + 2] = p[2];
  }

  let mesh = buildMesh3dFromTriangles({ positions: local });
  if (!mesh?.faces?.length || mesh.faces.length > GLB_ELEMENT_MAX_FACES) {
    return null;
  }
  if (!isMesh3dClosed(mesh)) mesh = orientMesh3dFaces(mesh);
  if (isMesh3dClosed(mesh) && getMesh3dSignedVolume(mesh) < 0) {
    mesh = { vertices: mesh.vertices, faces: mesh.faces.map(reverseFace) };
  }
  return mesh;
}
