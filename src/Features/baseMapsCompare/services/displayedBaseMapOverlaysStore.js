import { useSyncExternalStore } from "react";

// Number of base maps overlaid on the main one in the displayed 2D editor of
// the Dessin module (see useBaseMapOverlays), published by MainMapEditorV3 so
// the commands toolbar context knows whether several base maps are displayed
// without computing the overlays again. A module store, like
// baseMapOverlays/services/overlayFootprintsStore.

let value = 0;
const listeners = new Set();

export function setDisplayedBaseMapOverlaysCount(next) {
  const count = Number.isFinite(next) && next > 0 ? next : 0;
  if (count === value) return;
  value = count;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => value;

export function useDisplayedBaseMapOverlaysCount() {
  return useSyncExternalStore(subscribe, getSnapshot);
}
