import { useEffect } from "react";

import { useSelector } from "react-redux";

import { loadVectorPack } from "Features/vectorImport/services/vectorPackStore";
import getHiddenVectorLayerNames from "Features/vectorImport/utils/getHiddenVectorLayerNames";
import { getHiddenLayerIndexes } from "Features/vectorImport/utils/vectorPack";
import { getBaseMapVectorPackFileName } from "Features/vectorImport/utils/vectorImportSource";
import {
  BASE_MAPS_VECTOR_MODE,
  getBaseMapsVectorModeOpacity,
} from "Features/baseMaps/constants/baseMapsVectorMode";

import attachVectorPackToBaseMapGroup from "../js/utilsImagesManager/attachVectorPackToBaseMapGroup";

// Vectors imported with the base maps (DXF / SVG…): attaches the vector pack
// of every base map loaded in the 3D scene to its group, as merged
// geometries (attachVectorPackToBaseMapGroup), and keeps them in step with
// the vectors button and the layers menu of the base maps list, and with
// the bottom bar « Vecteurs » mode (hidden / translucent / as imported).
//
// Runs after each annotations load (`annotationsLoadTick`): the base map
// groups are guaranteed to exist then, and a group rebuilt meanwhile gets
// its vectors back.
export default function useAutoLoadBaseMapVectorsInThreedEditor({
  threedEditor,
  rendererIsReady,
}) {
  // data

  const annotationsLoadTick = useSelector(
    (s) => s.threedEditor.annotationsLoadTick
  );
  const hiddenVectorsBaseMapIds = useSelector(
    (s) => s.baseMaps.hiddenVectorsBaseMapIds
  );
  const hiddenNamesById = useSelector(
    (s) => s.baseMaps.hiddenVectorLayerNamesById
  );
  const vectorMode = useSelector((s) => s.viewers.baseMapsVectorMode);

  // effects

  useEffect(() => {
    const sceneManager = threedEditor?.sceneManager;
    const imagesManager = sceneManager?.imagesManager;
    if (!rendererIsReady || !imagesManager) return undefined;
    let cancelled = false;

    Object.values(imagesManager.baseMapsMap ?? {}).forEach((baseMap) => {
      const fileName = getBaseMapVectorPackFileName(baseMap);
      if (!fileName) return;
      const visible =
        vectorMode !== BASE_MAPS_VECTOR_MODE.NONE &&
        !hiddenVectorsBaseMapIds?.includes(baseMap.id);
      // a hidden pack is not even read
      (visible ? loadVectorPack(fileName) : Promise.resolve(null)).then(
        (pack) => {
          if (cancelled) return;
          const group = imagesManager.getGroup(baseMap.id);
          if (!group) return;
          const changed = attachVectorPackToBaseMapGroup(group, {
            baseMap: imagesManager.baseMapsMap[baseMap.id] ?? baseMap,
            pack,
            visible,
            opacity: getBaseMapsVectorModeOpacity(vectorMode),
            hiddenLayers: pack
              ? getHiddenLayerIndexes(
                  pack,
                  getHiddenVectorLayerNames(baseMap, hiddenNamesById)
                )
              : null,
          });
          if (changed) sceneManager.requestRender?.();
        }
      );
    });
    return () => {
      cancelled = true;
    };
  }, [
    threedEditor,
    rendererIsReady,
    annotationsLoadTick,
    hiddenVectorsBaseMapIds,
    hiddenNamesById,
    vectorMode,
  ]);
}
