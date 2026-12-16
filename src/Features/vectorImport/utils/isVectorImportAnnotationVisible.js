import {
  getBaseMapVectorImport,
  isVectorImportAnnotation,
} from "./vectorImportSource.js";

// Only suppress this import's annotations when its raster reference is
// active. User-created annotations and other listings remain visible.
export default function isVectorImportAnnotationVisible(annotation, baseMap) {
  const vectorImport = getBaseMapVectorImport(baseMap);
  if (
    !vectorImport ||
    !isVectorImportAnnotation(annotation) ||
    annotation.listingId !== vectorImport.listingId
  )
    return true;
  const active =
    baseMap.getActiveVersion?.() ??
    baseMap.versions?.find((version) => version.isActive && !version.deletedAt);
  return active?.id !== vectorImport.referenceVersionId;
}
