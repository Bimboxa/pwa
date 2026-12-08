import { Vector3 } from "three";

// World-space unit normal of a base map group's image plane (the plane
// geometry lies in the mesh-local XY plane, so its normal is local +Z —
// same convention as intersectBaseMapPlane). Null when the group holds no
// image plane.
export default function getBaseMapGroupNormal(group) {
  if (!group) return null;
  group.updateWorldMatrix(true, true);
  let mesh = null;
  group.traverse((child) => {
    if (!mesh && child.userData?.isBasemap && !child.userData?.isBasemapPreview)
      mesh = child;
  });
  if (!mesh) return null;
  return new Vector3(0, 0, 1).transformDirection(mesh.matrixWorld);
}
