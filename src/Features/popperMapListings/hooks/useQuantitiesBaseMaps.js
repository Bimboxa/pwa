import { useMemo } from "react";

import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";

// ---------------------------------------------------------------------------
// useQuantitiesBaseMaps — the base maps behind the quantities and counters
// of an annotations panel, as rows for its chips (BandQuantitiesBaseMaps):
// `baseMapIds` resolved to {id, name}, in the order of the base maps list.
// The ids come from the host: the base maps whose annotations badge is on
// in the base maps list (useDisplayedAnnotationsBaseMapIds — or, with the
// SCOPE grid displayed, the sheets whose annotations are not hidden).
// ---------------------------------------------------------------------------

export default function useQuantitiesBaseMaps({ baseMapIds }) {
  // data

  const { value: baseMaps } = useBaseMaps({ includeBlocksBaseMaps: true });

  // helpers

  const baseMapIdsKey = (baseMapIds ?? []).join("|");

  return useMemo(() => {
    const idSet = new Set(baseMapIdsKey ? baseMapIdsKey.split("|") : []);
    return (baseMaps ?? [])
      .filter((baseMap) => idSet.has(baseMap.id))
      .map((baseMap) => ({ id: baseMap.id, name: baseMap.name }));
  }, [baseMaps, baseMapIdsKey]);
}
