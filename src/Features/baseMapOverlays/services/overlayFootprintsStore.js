import { useSyncExternalStore } from "react";

// "overlay::" pseudo annotations of the displayed 2D editor (annotations of
// the other base maps shown on the main one — see
// getOverlayFootprintAnnotations / useSectionFootprintAnnotations), published
// by MainMapEditorV3 so the readers resolving the selection outside the
// editor (useSelectedAnnotation, the commands toolbar context) find them
// without computing them again. A module store (not redux): resolved
// annotations are large, non-serializable objects.

const EMPTY = [];

let value = EMPTY;
const listeners = new Set();

export function setOverlayFootprints(next) {
  const list = next?.length ? next : EMPTY;
  if (list === value) return;
  value = list;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => value;

export function useOverlayFootprints() {
  return useSyncExternalStore(subscribe, getSnapshot);
}
