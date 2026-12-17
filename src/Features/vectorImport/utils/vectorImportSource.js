// A base map created from a vector file keeps its import provenance under a
// key named after the source format. Every provenance has the same shape:
// { fileName, frame, layers, metersPerUnit, … }. The imported vectors are
// annotations owned by the base map (`isBaseMapAnnotation`, no listing).
// Imports made before that model also carry { listingId,
// annotationsVersionId, referenceVersionId }: their vectors sit in a
// dedicated listing and are shown by activating a blank version.
export const VECTOR_IMPORT_PROVENANCE_KEYS = ["dxf", "svg"];
const ANNOTATION_FLAGS = ["fromDXF", "fromSVG"];

export function getBaseMapVectorImport(baseMap) {
  for (const key of VECTOR_IMPORT_PROVENANCE_KEYS)
    if (baseMap?.[key]) return baseMap[key];
  return null;
}

export function isVectorImportAnnotation(annotation) {
  return ANNOTATION_FLAGS.some((flag) => annotation?.[flag]);
}

// Imported vector owned by its base map (no listing): shown or hidden with
// the vectors button of the base maps list.
export function isBaseMapVectorAnnotation(annotation) {
  return (
    Boolean(annotation?.isBaseMapAnnotation) &&
    isVectorImportAnnotation(annotation)
  );
}
