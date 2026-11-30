// Shared state of the 3D vertex height drag (useVertexDragPointerHandlers).
//
// - gesture flag: once the pointer moved past the drag threshold the hook
//   owns the whole gesture until the window-level pointerup; the pointerup /
//   hover paths of MainThreedEditor check it and stand down (same contract as
//   mesh3dLabelGestureStore — every handler sits on the same canvas element,
//   so propagation tricks are not reliable).
// - overlay: { x, y, label } | null — the chip following the cursor with the
//   live height delta (px relative to the 3D canvas).

let _active = false;
let _overlay = null;
// Hit test registered by the hook: (pointerEvent) => boolean.
let _grabTest = null;
const _listeners = new Set();

export function setVertexDragGestureActive(active) {
  _active = Boolean(active);
}

export function isVertexDragGestureActive() {
  return _active;
}

// Whether a pointerdown at this event would grab a sub-selected vertex / edge
// for a height drag. Side-effect free: MainThreedEditor asks before starting
// its Shift lasso, so Shift+drag on a selected vertex moves it instead (the
// answer does not depend on the order the canvas listeners run in).
export function setVertexDragGrabTest(test) {
  _grabTest = test;
}

export function wouldVertexDragGrab(event) {
  return Boolean(_grabTest?.(event));
}

export function setVertexDragOverlay(overlay) {
  _overlay = overlay;
  _listeners.forEach((listener) => listener());
}

export function getVertexDragOverlay() {
  return _overlay;
}

export function subscribeVertexDragOverlay(listener) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}
