import { useMemo } from "react";

import useVisibleReferencePoints from "./useVisibleReferencePoints";

import getReferencePointPxOnBaseMap from "../utils/getReferencePointPxOnBaseMap";

const EMPTY = [];

// The visible reference points of the scope, projected on the plane of
// `baseMap`: [{ point, px: { x, y, offset } }] in the pixel frame of its
// annotations. Empty while the display is off, the hook is disabled, or the
// base map has no scale.
export default function useReferencePointsOnBaseMap(
  baseMap,
  { enabled = true } = {}
) {
  const points = useVisibleReferencePoints();

  return useMemo(() => {
    if (!enabled || !baseMap || points.length === 0) return EMPTY;
    const items = [];
    points.forEach((point) => {
      const px = getReferencePointPxOnBaseMap(point, baseMap);
      if (px) items.push({ point, px });
    });
    return items.length > 0 ? items : EMPTY;
  }, [enabled, baseMap, points]);
}
