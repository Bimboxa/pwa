// Dispatches a synthetic (untrusted) mouse event on `target`. Used by the
// touch → mouse bridge of MapEditorViewport: the whole editor interaction is
// written with mouse events, a finger replays them.
export default function dispatchSyntheticMouseEvent(
  type,
  { target, x, y, buttons = 0, detail = 0, relatedTarget = null }
) {
  if (!target) return;
  const isContextMenu = type === "contextmenu";
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    clientX: x,
    clientY: y,
    screenX: x,
    screenY: y,
    button: isContextMenu ? 2 : 0,
    buttons: isContextMenu ? 2 : buttons,
    detail,
    relatedTarget,
  });
  target.dispatchEvent(event);
}
