// Solid part of a converted mesh: its faces without the sheets of the
// zero-thickness inner zones, appended last by convertObject3DToMesh3d and
// counted in `sheetFaceCount`. A sheet hangs on edges of the solid (three
// faces on an edge): the closed / oriented checks apply to the solid alone.
//
// Pure (no three.js): node-testable.
export default function getMesh3dSolidPart(mesh) {
  const count = mesh?.sheetFaceCount || 0;
  if (!count) return mesh;
  return { vertices: mesh.vertices, faces: mesh.faces.slice(0, -count) };
}
