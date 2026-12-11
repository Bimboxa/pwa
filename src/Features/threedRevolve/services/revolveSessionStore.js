// Tiny external store of the « Révolution » command (REVOLVE): the points
// clicked in the 3D view, shared by the overlay (RevolveOverlayThreed, which
// writes them) and the drawing helper (SectionRevolveHelper, which reads the
// step to show).
//
// pivot: world {x, y, z} — the clicked point of the axis (first click).
// dirPoint: world {x, y, z} — second point of a free axis (axis mode
// "OTHER"), null otherwise.

const EMPTY = { pivot: null, dirPoint: null };

let _session = EMPTY;
const _listeners = new Set();

function set(session) {
  _session = session;
  _listeners.forEach((listener) => listener());
}

export function getRevolveSession() {
  return _session;
}

export function setRevolvePivot(pivot) {
  set({ pivot: pivot ?? null, dirPoint: null });
}

export function setRevolveDirPoint(dirPoint) {
  set({ ..._session, dirPoint: dirPoint ?? null });
}

export function resetRevolveSession() {
  if (_session !== EMPTY) set(EMPTY);
}

export function subscribeRevolveSession(listener) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}
