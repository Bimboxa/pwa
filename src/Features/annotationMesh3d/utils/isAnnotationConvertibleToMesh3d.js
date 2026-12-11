// Whether a regular annotation may be turned into an `isMesh3d` annotation
// (its 3D solid frozen into a face mesh) by a push/pull or a line drawn on
// one of its faces.
//
// Only the annotations whose solid is a plain extrusion qualify: generated
// shapes (revolutions, swept profiles, shells, ramps) would turn into
// thousands of facets, and openings are glued to their host wall.
//
// options.allowInlineExtrusion: the swept sheet of a POLYLINE carrying its
// own profile (isInlineExtrusionPolyline: « Extruder le long d'une ligne »,
// inline profile) qualifies too — for the « Crayon », whose trace on one of
// its faces becomes an edge of its mesh. The face cap of the conversion
// (convertObject3DToMesh3d MAX_FACES) still refuses a densely sampled sweep.
//
// options.allowRaisedInnerLines: inner lines carrying heights (a raised inner
// point, a zone moved as a block: « Décaissé ») no longer refuse — for the
// face SELECTION (getDisplayedMesh3d reads the displayed solid, whose steps
// and risers are plain faces) and for the deletion of a selected face
// (deleteMesh3dPartsService: the solid is frozen as it is displayed, the
// heights stop being parametric — « Réinitialiser » restores them).
const CONVERTIBLE_TYPES = ["POLYGON", "POLYLINE", "STRIP"];

// Inner lines lying in the face of the surface: no height on an inner point,
// no zone moved as a block (innerLineFaces, « Décaissé »).
function hasFlatInnerLines(annotation) {
  const isRaised = (point) =>
    (Number(point?.offsetTop) || 0) !== 0 ||
    (Number(point?.offsetBottom) || 0) !== 0;
  return (
    !(annotation.innerPoints ?? []).some(isRaised) &&
    !(annotation.innerLineFaces ?? []).some(
      (face) => (Number(face?.delta) || 0) !== 0
    )
  );
}

export default function isAnnotationConvertibleToMesh3d(
  annotation,
  { allowInlineExtrusion = false, allowRaisedInnerLines = false } = {}
) {
  if (!annotation || annotation.isMesh3d) return false;
  if (!CONVERTIBLE_TYPES.includes(annotation.type)) return false;
  if (annotation.isOpening || annotation.isMeshCell) return false;
  if (annotation.shape3D?.key) return false;
  const hasLines = (lines) => lines?.some((l) => l?.points?.length >= 2);
  if (
    (hasLines(annotation.profileLines) &&
      !(allowInlineExtrusion && annotation.type === "POLYLINE")) ||
    hasLines(annotation.isoHeightLines) ||
    // height cuts: the stepped faces are parametric (computeHeightFaces)
    hasLines(annotation.heightCuts) ||
    // inner lines carrying heights: the faces are parametric (heights per
    // vertex, zones moved as blocks). FLAT inner lines qualify: the zones
    // they delimit become faces of the mesh (convertObject3DToMesh3d).
    (hasLines(annotation.innerLines) &&
      !allowRaisedInnerLines &&
      !hasFlatInnerLines(annotation)) ||
    hasLines(annotation.guideLines)
  ) {
    return false;
  }
  return true;
}
