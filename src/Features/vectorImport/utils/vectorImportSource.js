// A base map created from a vector file keeps its import provenance under a
// key named after the source format. Every provenance has the same shape:
// { listingId, annotationsVersionId, referenceVersionId, frame, layers, … }.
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
