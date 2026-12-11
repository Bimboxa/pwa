import db from "App/db/db";

import writeMesh3dService from "Features/annotationMesh3d/services/writeMesh3dService";

// Commit of the « Révolution » command: the POLYLINE `annotationId` BECOMES
// the revolved surface — same row (id, template, listing), converted into a
// baked mesh (POLYGON isMesh3d) by writeMesh3dService. The profile is not
// kept as a parametric source: the mesh is the geometry from now on (the
// conversion snapshot `mesh3dSource` still allows « Réinitialiser »).
// One undo step.
//
// mesh: LOCAL mesh of the base map frame, absolute z (buildRevolveMesh).
// metrics: getBaseMapForRender of the annotation's base map.
//
// Returns the written annotation, or null.
export default async function commitRevolveService({
  annotationId,
  mesh,
  metrics,
  dispatch,
}) {
  if (!annotationId || !mesh?.faces?.length || !metrics) return null;
  // The live row: the profile may have been edited since the command armed.
  const annotation = await db.annotations.get(annotationId);
  if (!annotation || annotation.deletedAt || annotation.isMesh3d) return null;
  return await writeMesh3dService({
    annotation,
    mesh,
    baseOffsetZ: 0,
    metrics,
    dispatch,
  });
}
