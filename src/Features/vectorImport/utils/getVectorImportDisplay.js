import { getBaseMapVectorImport } from "./vectorImportSource.js";

// Display state of a base map imported from a vector file. Its two versions
// share the same coordinates: the blank one shows the imported annotations
// (« vectors »), the reference one their rasterized image.
// Returns null when the base map is not an import or lost one of the two.
export default function getVectorImportDisplay(baseMap) {
  const vectorImport = getBaseMapVectorImport(baseMap);
  if (!vectorImport) return null;
  const versions = (baseMap.versions ?? []).filter((v) => !v.deletedAt);
  const { annotationsVersionId, referenceVersionId } = vectorImport;
  if (
    !versions.some((v) => v.id === annotationsVersionId) ||
    !versions.some((v) => v.id === referenceVersionId)
  )
    return null;
  const active = versions.find((v) => v.isActive);
  const vectorsShown = active?.id !== referenceVersionId;
  return {
    vectorsShown,
    // version to activate to flip the display
    toggleVersionId: vectorsShown ? referenceVersionId : annotationsVersionId,
  };
}
