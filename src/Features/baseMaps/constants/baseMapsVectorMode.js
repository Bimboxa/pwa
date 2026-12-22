import {
  HideSourceOutlined,
  Polyline,
  PolylineOutlined,
} from "@mui/icons-material";

// Global display of the vectors carried by base maps (vector pack of a DXF /
// SVG / PDF import, Features/vectorImport), layered over the per-base-map
// vectors button and layers menu: 2D map editors, base maps grid and 3D
// scene all read it. Per-scope local state (viewers.baseMapsVectorMode).
export const BASE_MAPS_VECTOR_MODE = {
  NONE: "NONE", // no vector: not drawn, not picked by the brush / hover
  FADED: "FADED", // translucent, the annotations stand out
  NORMAL: "NORMAL", // as imported
};

export const FADED_VECTORS_OPACITY = 0.5;

export const BASE_MAPS_VECTOR_MODE_OPTIONS = [
  {
    key: BASE_MAPS_VECTOR_MODE.NONE,
    label: "Aucun",
    tooltip: "Vecteurs masqués",
    Icon: HideSourceOutlined,
  },
  {
    key: BASE_MAPS_VECTOR_MODE.FADED,
    label: "Transparent",
    tooltip: "Vecteurs transparents (50 %)",
    Icon: PolylineOutlined,
  },
  {
    key: BASE_MAPS_VECTOR_MODE.NORMAL,
    label: "Normal",
    tooltip: "Vecteurs",
    Icon: Polyline,
  },
];

export function isBaseMapsVectorMode(value) {
  return Object.values(BASE_MAPS_VECTOR_MODE).includes(value);
}

// Opacity factor of the vectors for a mode (1 = as imported).
export function getBaseMapsVectorModeOpacity(mode) {
  return mode === BASE_MAPS_VECTOR_MODE.FADED ? FADED_VECTORS_OPACITY : 1;
}
