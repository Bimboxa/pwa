import { useSyncExternalStore } from "react";

// Add-point helper of the selected base map trace, as hovered in the 2D
// editor: { baseMapId, x } with `x` the normalized abscissa [0..1] of the
// base map image, or null. A module store (not redux): it changes on every
// pointer move and only the trace preview popper reads it.
let value = null;
const listeners = new Set();

export function setTraceHover(next) {
  const same =
    (!next && !value) ||
    (next && value && next.baseMapId === value.baseMapId && next.x === value.x);
  if (same) return;
  value = next ?? null;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => value;

export function useTraceHover() {
  return useSyncExternalStore(subscribe, getSnapshot);
}
