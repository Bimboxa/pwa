import { useMemo } from "react";

import { useSelector } from "react-redux";

import canOverlayBaseMapIn2d from "Features/baseMaps/js/canOverlayBaseMapIn2d";

// Base maps whose subtraction footprints ("foreign::" annotations) must not be
// drawn on the main base map in the 2D editor: the ones that can be overlaid
// on it (their row offers the annotations badge toggle in the base maps list)
// and whose badge is off. A base map without that toggle keeps its footprints
// (nothing could switch them back on).
//
// Returns a memoized Set, or null when there is nothing to hide.
export default function useHiddenForeignFootprintBaseMapIdSet({
  baseMap,
  baseMaps,
}) {
  // data

  const annotationsIds = useSelector(
    (s) => s.viewers.annotationsBaseMapIdsIn2d
  );

  // helpers

  return useMemo(() => {
    if (!baseMap) return null;
    const shown = new Set(annotationsIds);
    const hidden = new Set();
    for (const bm of baseMaps ?? []) {
      if (bm.id === baseMap.id || shown.has(bm.id)) continue;
      if (canOverlayBaseMapIn2d(bm, baseMap)) hidden.add(bm.id);
    }
    return hidden.size > 0 ? hidden : null;
  }, [baseMap, baseMaps, annotationsIds]);
}
