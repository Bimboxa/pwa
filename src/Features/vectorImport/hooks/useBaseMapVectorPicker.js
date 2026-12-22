import { useMemo } from "react";

import { useSelector } from "react-redux";

import { getBaseMapReferenceSize } from "Features/baseMaps/js/getBaseMapRenderScale";

import useBaseMapVectorPack from "./useBaseMapVectorPack";
import { getVectorPackIndex } from "../services/vectorPackStore";
import createBaseMapVectorPicker from "../utils/createBaseMapVectorPicker";
import getHiddenVectorLayerNames from "../utils/getHiddenVectorLayerNames";
import { getHiddenLayerIndexes } from "../utils/vectorPack";
import isBaseMapVectorsHidden from "../utils/isBaseMapVectorsHidden";

// Pointer queries on the DISPLAYED vectors of a base map (utils/
// createBaseMapVectorPicker): null when the base map has no vectors, while
// they load, or when they are hidden from the base maps list. Hidden source
// layers are skipped.
export default function useBaseMapVectorPicker(
  baseMap,
  { enabled = true } = {}
) {
  // data

  const baseMapId = baseMap?.id;
  const hidden = useSelector((s) => isBaseMapVectorsHidden(s, baseMapId));
  const hiddenNamesById = useSelector(
    (s) => s.baseMaps.hiddenVectorLayerNamesById
  );
  const pack = useBaseMapVectorPack(baseMap, { enabled: enabled && !hidden });

  // helpers

  const hiddenLayerNamesKey = getHiddenVectorLayerNames(
    baseMap,
    hiddenNamesById
  ).join("\n");
  const imageSize = baseMap ? getBaseMapReferenceSize(baseMap) : null;
  const width = imageSize?.width;
  const height = imageSize?.height;
  const projectId = baseMap?.projectId;

  return useMemo(() => {
    if (!pack || hidden || !baseMapId) return null;
    return createBaseMapVectorPicker({
      pack,
      getIndex: () => getVectorPackIndex(pack),
      hiddenLayers: getHiddenLayerIndexes(
        pack,
        hiddenLayerNamesKey.split("\n")
      ),
      baseMap: { id: baseMapId, projectId },
      imageSize: { width, height },
    });
  }, [pack, hidden, baseMapId, projectId, hiddenLayerNamesKey, width, height]);
}
