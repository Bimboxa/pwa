import buildMesh3dFromTriangles from "../../annotationMesh3d/utils/buildMesh3dFromTriangles.js";
import { getMesh3dSignedVolume } from "../../annotationMesh3d/utils/getMesh3dQties.js";
import isMesh3dClosed from "../../annotationMesh3d/utils/isMesh3dClosed.js";
import { reverseFace } from "../../annotationMesh3d/utils/mesh3dTopology.js";
import orientMesh3dFaces from "../../annotationMesh3d/utils/orientMesh3d.js";

import { GLB_ELEMENT_MAX_FACES } from "./glbLayersConstants.js";

// Translation that lands a model (glTF frame: meters, y up) in the LOCAL
// frame of a base map (meters, z = plane normal): the centre of its
// footprint on `point` and its base at point.z — the pose of an OBJECT_3D
// (buildObject3DModelWrap), so the two outcomes of the drop dialog land at
// the same place.
//
// glTF (x, y, z) -> local (x, -z, y): the Rx(+90°) of the OBJECT_3D wrapper.
// bbox: { min, max } of the model in its own frame.
export function getGlbToLocalOffset(bbox, point) {
  const cx = (bbox.min.x + bbox.max.x) / 2;
  const cz = (bbox.min.z + bbox.max.z) / 2;
  return {
    x: point.x - cx,
    y: point.y + cz,
    z: (point.z || 0) - bbox.min.y,
  };
}

// One element of a layered GLB -> the LOCAL mesh of its annotation
// ({ vertices: [{x, y, z}], faces: [{loop, holes}] }, absolute local z), or
// null when nothing can be built (degenerate triangles, more planar faces
// than GLB_ELEMENT_MAX_FACES).
//
// positions: triangle soup in the glTF frame (getGlbLayers). offset:
// getGlbToLocalOffset. A watertight element comes out wound outward (it gets
// a volume); an open one is kept as it is, re-wound consistently when
// possible.
export default function buildGlbElementMesh3d({ positions, offset }) {
  if (!positions?.length || !offset) return null;
  const local = new Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    local[i] = positions[i] + offset.x;
    local[i + 1] = -positions[i + 2] + offset.y;
    local[i + 2] = positions[i + 1] + offset.z;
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
