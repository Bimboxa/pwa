// Tiny external store connecting useSurfaceLayoutPointerHandlers (imperative
// pointer code) to the SurfaceLayoutOverlayThreed DOM overlay (React) — same
// pattern as meshBrushOverlayStore.
//
// State (coordinates are px relative to the 3D canvas):
// - cursor: { x, y, label, detail, tone } | null — helper following the
//   mouse. tone: "OK", "WARNING" (strong stretch) or "REFUSED".
// - anchor: { x, y, snapped } | null — the anchor corner on screen.

let _state = { cursor: null, anchor: null };
const _listeners = new Set();

export function setSurfaceLayoutOverlay(partial) {
  _state = { ..._state, ...partial };
  _listeners.forEach((listener) => listener());
}

export function clearSurfaceLayoutOverlay() {
  if (!_state.cursor && !_state.anchor) return;
  setSurfaceLayoutOverlay({ cursor: null, anchor: null });
}

export function getSurfaceLayoutOverlayState() {
  return _state;
}

export function subscribeSurfaceLayoutOverlay(listener) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}
