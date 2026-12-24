// True for a library manifest entry that places a 3D model (a .glb). Those are
// the only entries the library exposes; they are placed with the ONE_CLICK /
// OBJECT_3D flow.
export default function isObject3DEntry(object) {
  return object?.drawingShape === "OBJECT_3D" || Boolean(object?.file3d);
}
