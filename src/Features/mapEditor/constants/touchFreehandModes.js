// Drawing modes made of a series of clicked points: on a touch screen they
// can also be traced freehand (« Main levée » of ToolbarDrawingTouch), the
// stroke being vectorized into those points when the finger is lifted.
export const TOUCH_FREEHAND_MODES = [
  "CLICK",
  "POLYLINE_CLICK",
  "POLYGON_CLICK",
];

export function isTouchFreehandMode(drawingMode) {
  return TOUCH_FREEHAND_MODES.includes(drawingMode);
}
