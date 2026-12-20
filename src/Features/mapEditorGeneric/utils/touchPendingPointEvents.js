// Touch drawing, point-by-point: a tap / aim only places a PENDING point (see
// the touch gestures of MapEditorViewport). The on-screen drawing bar has no
// access to the viewport — it asks for the pending point to be committed or
// dropped through these window events.
export const TOUCH_PENDING_POINT_CONFIRM_EVENT =
  "mapeditor:touch-pending-point-confirm";
export const TOUCH_PENDING_POINT_CLEAR_EVENT =
  "mapeditor:touch-pending-point-clear";

export function confirmTouchPendingPoint() {
  window.dispatchEvent(new Event(TOUCH_PENDING_POINT_CONFIRM_EVENT));
}

export function clearTouchPendingPoint() {
  window.dispatchEvent(new Event(TOUCH_PENDING_POINT_CLEAR_EVENT));
}
