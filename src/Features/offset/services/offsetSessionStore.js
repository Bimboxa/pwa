// Tiny external store of the « Offset » command (OFFSET), shared by the
// editor layers (OffsetLayer2d / OffsetOverlayThreed, which write it), the
// cursor badge (OffsetCursorBadge) and the drawing helper
// (SectionOffsetHelper) — no Redux dispatch per pointer move.
//
// stage: "PICK" (a click picks the hovered line) → "DISTANCE" (the offset
//   follows the cursor; a click, Enter or Space validates).
// buffer: the typed distance in meters ("" = free, the cursor decides); it
//   locks the distance, the cursor keeps choosing the side. It is KEPT from
//   one offset to the next until the command is left (several lines offset
//   by the same delta).
// isBufferKept: the buffer comes from a previous offset — the next typed
//   key starts a new value instead of completing it.
// badge: {x, y, text, locked, tone} next to the cursor (client px), null
//   when there is nothing to show; tone "error" for a refusal.

export const OFFSET_STAGES = { PICK: "PICK", DISTANCE: "DISTANCE" };

const EMPTY = {
  stage: OFFSET_STAGES.PICK,
  buffer: "",
  isBufferKept: false,
  badge: null,
};

let _session = EMPTY;
const _listeners = new Set();

function set(session) {
  _session = session;
  _listeners.forEach((listener) => listener());
}

export function getOffsetSession() {
  return _session;
}

export function patchOffsetSession(patch) {
  set({ ..._session, ...patch });
}

// Stage change; the typed distance is carried over.
export function setOffsetStage(stage) {
  set({ ..._session, stage, isBufferKept: Boolean(_session.buffer) });
}

// Edit of the typed distance: `edit(buffer) → buffer`, on an empty buffer
// when the current one was carried over from a previous offset.
export function editOffsetBuffer(edit) {
  const base = _session.isBufferKept ? "" : _session.buffer;
  set({ ..._session, buffer: edit(base), isBufferKept: false });
}

export function setOffsetBadge(badge) {
  if (!badge && !_session.badge) return;
  set({ ..._session, badge: badge ?? null });
}

export function resetOffsetSession() {
  if (_session !== EMPTY) set(EMPTY);
}

export function subscribeOffsetSession(listener) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}

// Click of the 2D editor (InteractionLayer's OFFSET branch) → the mounted
// OffsetLayer2d.
let _clickHandler = null;

export function setOffsetClickHandler(handler) {
  _clickHandler = handler;
  return () => {
    if (_clickHandler === handler) _clickHandler = null;
  };
}

export function fireOffsetClick() {
  if (!_clickHandler) return false;
  _clickHandler();
  return true;
}
