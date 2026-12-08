import { useSyncExternalStore } from "react";

// World position [x, y, z] of the scale figure while its avatar is dragged
// in the 2D editor (LayerScaleFigure2d), null otherwise. A module store (not
// redux): it changes on every pointer move and only the section view popper
// reads it, to move the mark of the figure live — the slice is written on
// the drop only.
let value = null;
const listeners = new Set();

export function setScaleFigureDraftPosition(next) {
  if (!next && !value) return;
  value = next ?? null;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => value;

export function useScaleFigureDraftPosition() {
  return useSyncExternalStore(subscribe, getSnapshot);
}
