import areBaseMapsParallel from "./areBaseMapsParallel";

// Can `baseMap` be overlaid on `mainBaseMap` in the 2D editor? Both scales are
// needed to place it, and the two planes must be parallel. This is the
// condition under which the base maps list offers the annotations badge
// toggle of a row (viewers.annotationsBaseMapIdsIn2d).
export default function canOverlayBaseMapIn2d(baseMap, mainBaseMap) {
  if (!baseMap || !mainBaseMap) return false;
  return (
    mainBaseMap.getMeterByPx?.() > 0 &&
    baseMap.getMeterByPx?.() > 0 &&
    areBaseMapsParallel(baseMap, mainBaseMap)
  );
}
