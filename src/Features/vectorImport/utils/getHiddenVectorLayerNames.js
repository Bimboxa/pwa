import { getBaseMapVectorImport } from "./vectorImportSource.js";

// Layers of the source file of a vector import that are hidden on this base
// map: the user's choice of the session (baseMaps.hiddenVectorLayerNamesById,
// set from the layers menu of the base maps list), else the layers hidden in
// the import dialog (`initiallyHidden` of the provenance).
export default function getHiddenVectorLayerNames(baseMap, hiddenNamesById) {
  const chosen = hiddenNamesById?.[baseMap?.id];
  if (chosen) return chosen;
  return (getBaseMapVectorImport(baseMap)?.layers ?? [])
    .filter((layer) => layer.initiallyHidden)
    .map((layer) => layer.name);
}
