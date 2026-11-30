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
const _listeners = new Set();

export function setVertexDragGestureActive(active) {
  _active = Boolean(active);
}

export function isVertexDragGestureActive() {
  return _active;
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
