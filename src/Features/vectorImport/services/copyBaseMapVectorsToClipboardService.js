import { loadVectorPack } from "./vectorPackStore";
import getVectorPackDebugText from "../utils/getVectorPackDebugText";
import { getHiddenLayerIndexes } from "../utils/vectorPack";
import { getBaseMapVectorPackFileName } from "../utils/vectorImportSource";

// Debug: copies the vectors of a base map to the clipboard as text
// (utils/getVectorPackDebugText), to paste them in an AI tool. The layers
// unchecked in the layers menu are left out.
// Returns the number of copied objects; throws when the base map has no
// readable pack or the clipboard refuses the write.
export default async function copyBaseMapVectorsToClipboardService({
  baseMap,
  hiddenLayerNames = [],
}) {
  const pack = await loadVectorPack(getBaseMapVectorPackFileName(baseMap));
  if (!pack) throw new Error("No vector pack for this base map.");
  const { text, objectCount } = getVectorPackDebugText({
    pack,
    baseMapName: baseMap.name ?? null,
    meterByPx: baseMap.getMeterByPx?.() ?? baseMap.meterByPx ?? null,
    hiddenLayers: getHiddenLayerIndexes(pack, hiddenLayerNames),
  });
  await navigator.clipboard.writeText(text);
  return objectCount;
}
