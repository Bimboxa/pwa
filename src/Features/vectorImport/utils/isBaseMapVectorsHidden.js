import { BASE_MAPS_VECTOR_MODE } from "Features/baseMaps/constants/baseMapsVectorMode";

// Whether the vectors of a base map are hidden: by the bottom bar
// « Vecteurs » mode (viewers.baseMapsVectorMode = NONE, every base map) or by
// the vectors button of that base map (baseMaps.hiddenVectorsBaseMapIds).
// Hidden vectors are neither drawn nor read by the brush / hover detection.
export function isVectorsModeNone(state) {
  return state.viewers.baseMapsVectorMode === BASE_MAPS_VECTOR_MODE.NONE;
}

export default function isBaseMapVectorsHidden(state, baseMapId) {
  return (
    isVectorsModeNone(state) ||
    Boolean(state.baseMaps.hiddenVectorsBaseMapIds?.includes(baseMapId))
  );
}
