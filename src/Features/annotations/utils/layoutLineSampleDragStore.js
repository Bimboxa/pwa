// Live position of the two sample bars of a layout line ("ligne de
// calepinage", TICKS render mode) while they are dragged along the line:
// a module-level value with subscribers, not Redux state — it changes on
// every mouse move and only the node of the dragged annotation reads it
// (NodePolylineStatic, through useSyncExternalStore).
//
//   { annotationId, lineIndex, samplePosition } | null
//
// Set by InteractionLayer during the drag and kept until the committed
// value is read back from the DB (no flash of the previous position).
let current = null;
const listeners = new Set();

function emit() {
  listeners.forEach((listener) => listener());
}

export function setLayoutLineSampleDrag(value) {
  current = value ?? null;
  emit();
}

export function getLayoutLineSampleDrag() {
  return current;
}

export function subscribeLayoutLineSampleDrag(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
