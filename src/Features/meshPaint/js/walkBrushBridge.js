// Bridge between the first-person walk (threedEditor/hooks/useWalkMode,
// imperative) and the brush armed meanwhile (useMeshBrushPointerHandlers in
// aim mode): the brush registers what a shot does, the walk fires it on
// Space. No shot registered (brush not armed, another walk tool): no-op.

let _shoot = null;

// fn: () => void — paints / removes the part under the crosshair. null on
// cleanup.
export function setWalkBrushShot(fn) {
  _shoot = typeof fn === "function" ? fn : null;
}

export function shootWalkBrush() {
  _shoot?.();
}
