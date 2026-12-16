// The plan projection of an annotation mesh (`isMesh3d`) as a plain flat
// POLYGON: its `points` / `cuts` ARE the projection (re-derived by
// writeMesh3dService at every write), so dropping the mesh fields is enough.
// Input of the 2D geometry commands that read the footprint of a mesh
// (« Dupliquer », « Contours »). The view keeps the id of its source and its
// `offsetZ` (the altitude the mesh stands on).
//
// Returns the annotation itself when it is not a mesh, null when the
// projection has no area (`mesh3dPlanIsSegment`: a lone vertical face, its
// points are a thin quad around a segment).
export default function getMesh3dPlanAnnotation(annotation) {
  if (!annotation?.isMesh3d) return annotation ?? null;
  if (annotation.mesh3dPlanIsSegment) return null;
  const plan = { ...annotation, type: "POLYGON", height: 0 };
  delete plan.isMesh3d;
  delete plan.mesh3d;
  delete plan.mesh3dSource;
  delete plan.mesh3dPlanIsSegment;
  return plan;
}
