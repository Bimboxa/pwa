// A base map created from a vector file keeps its import provenance under a
// key named after the source format. Every provenance has the same shape:
// { fileName, frame, layers, metersPerUnit, vectors: { fileName }, … }.
// The imported vectors live in ONE binary file of the base map (the pack,
// see utils/vectorPack.js and services/vectorPackStore.js) — they are not
// annotations.
// Imports made before that model also carry { listingId,
// annotationsVersionId, referenceVersionId }: their vectors sit in a
// dedicated listing and are shown by activating a blank version.
// `pdf`: vectors read from the PDF page a base map was made of
// (Features/pdfVectors) — { layers, vectors: { fileName }, filters,
// objectCount }; the page itself is described by `createdFrom`.
export const VECTOR_IMPORT_PROVENANCE_KEYS = ["dxf", "svg", "pdf"];
const ANNOTATION_FLAGS = ["fromDXF", "fromSVG"];

export function getBaseMapVectorImport(baseMap) {
  for (const key of VECTOR_IMPORT_PROVENANCE_KEYS)
    if (baseMap?.[key]) return baseMap[key];
  return null;
}

// db.files key of the vector pack of a base map, null without one.
export function getBaseMapVectorPackFileName(baseMap) {
  return getBaseMapVectorImport(baseMap)?.vectors?.fileName ?? null;
}

// Id of an imported vector inside its base map: what `createdFromVectorId`
// holds on the annotations the brush creates from it.
export function getBaseMapVectorId(baseMapId, objectIndex) {
  return `${baseMapId}:${objectIndex}`;
}

// Row of a legacy import (vectors stored in a dedicated listing).
export function isVectorImportAnnotation(annotation) {
  return ANNOTATION_FLAGS.some((flag) => annotation?.[flag]);
}
