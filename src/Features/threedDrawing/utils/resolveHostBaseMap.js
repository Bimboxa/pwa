import worldToBaseMapNormalized from "../../baseMaps/js/worldToBaseMapNormalized.js";

import pickHostBaseMap from "./pickHostBaseMap.js";

// Host base map of a shape drawn in 3D, in order:
//   1. a base map carried unanimously by the drawn vertices (PLANE / scan
//      snaps stamp the plan the cursor was on);
//   2. the preferred base map (`preferredBaseMapId`: the one selected in 3D,
//      else the main one selected in 2D), when the shape projects on it —
//      the user draws relative to the plan they work on, even from vertices /
//      edges of existing annotations and axis locks, which carry no base map;
//   3. the centroid heuristic (pickHostBaseMap): the base map whose footprint
//      contains the shape, then the closest plane. Without the preferred map
//      it re-hosted a face drawn 2 m above the selected plan on an upper
//      floor's plan, where nothing showed on the plan being edited.
//
// `preferSelectedBaseMap` swaps 1 and 2 (the shapes of the drawing tool:
// line, surface, rectangle, band): the selected base map hosts the shape
// whatever plan the points were clicked on — a profile drawn on a section
// plane shown as a drawing aid belongs to the plan being edited, with its
// altitudes, not to the section. The carried base map only decides when no
// base map is selected. Drawing on another plan = selecting it first.
//
// vertices: [{x, y, z, baseMapId?}] in world space. Returns a base map of
// `baseMaps` or null.
export default function resolveHostBaseMap({
  vertices,
  baseMaps,
  preferredBaseMapId = null,
  preferSelectedBaseMap = false,
}) {
  if (!vertices?.length || !baseMaps?.length) return null;

  const getPreferred = () => {
    if (!preferredBaseMapId) return null;
    const preferred = baseMaps.find((b) => b.id === preferredBaseMapId) ?? null;
    return preferred &&
      vertices.every((v) => worldToBaseMapNormalized(v, preferred))
      ? preferred
      : null;
  };

  if (preferSelectedBaseMap) {
    const preferred = getPreferred();
    if (preferred) return preferred;
  }

  const carriedIds = new Set(vertices.map((v) => v.baseMapId).filter(Boolean));
  if (carriedIds.size === 1) {
    const id = carriedIds.values().next().value;
    const carried = baseMaps.find((b) => b.id === id) ?? null;
    if (carried) return carried;
  }

  const preferred = getPreferred();
  if (preferred) return preferred;

  return pickHostBaseMap(vertices, baseMaps);
}
