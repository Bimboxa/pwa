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
const CONVERTIBLE_TYPES = ["POLYGON", "POLYLINE", "STRIP"];

export default function isAnnotationConvertibleToMesh3d(
  annotation,
  { allowInlineExtrusion = false } = {}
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
    // inner lines: the faces are parametric (heights per vertex)
    hasLines(annotation.innerLines) ||
    hasLines(annotation.guideLines)
  ) {
    return false;
  }
  return true;
}
