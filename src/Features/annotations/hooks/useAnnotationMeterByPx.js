import { useMemo } from "react";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";

// Scale (meters per pixel) to compute an annotation's quantities with: the
// one of ITS OWN base map — a 3D selection can target an annotation of
// another base map than the main one. Fallback: the main base map.
// Same rule as the multi-selection totals (ToolbarEditAnnotations).
export default function useAnnotationMeterByPx(annotation) {
  const mainBaseMap = useMainBaseMap();
  const { value: baseMaps } = useBaseMaps();

  const baseMapId = annotation?.baseMapId;

  const ownMeterByPx = useMemo(
    () => (baseMaps || []).find((bm) => bm.id === baseMapId)?.meterByPx,
    [baseMaps, baseMapId]
  );

  return ownMeterByPx ?? mainBaseMap?.meterByPx;
}
