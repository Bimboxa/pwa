// « Comparer les fonds de plan » (2D editor of the Dessin module): a slider
// reveals the main base map on one side and the base maps overlaid on it
// (Features/baseMapOverlays) on the other side.

// Direction of the slider LINE: a vertical line slides left / right, a
// horizontal line slides up / down.
export const COMPARE_AXIS_VERTICAL = "VERTICAL";
export const COMPARE_AXIS_HORIZONTAL = "HORIZONTAL";

export const isCompareAxis = (value) =>
  value === COMPARE_AXIS_VERTICAL || value === COMPARE_AXIS_HORIZONTAL;

// Clip paths of the two sides (StaticMapContent defines them, the slider
// rewrites their polygons imperatively).
export const COMPARE_CLIP_MAIN_ID = "base-maps-compare-clip-main";
export const COMPARE_CLIP_OTHERS_ID = "base-maps-compare-clip-others";
export const COMPARE_CLIP_MAIN_POLYGON_ID = `${COMPARE_CLIP_MAIN_ID}-polygon`;
export const COMPARE_CLIP_OTHERS_POLYGON_ID = `${COMPARE_CLIP_OTHERS_ID}-polygon`;

// Group clipped to the main side: its screen matrix gives the user space the
// clip polygons are written in.
export const COMPARE_MAIN_GROUP_ATTRIBUTE = "data-base-maps-compare-main";
