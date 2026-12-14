// Stack of the annotations lying under the last selection click, shared by
// the 2D and 3D editors: Tab / Shift+Tab then walks the selection through it
// (click = the top one, Tab = the next one under the same point).
//
// Module-level and transient on purpose (not Redux): the stack belongs to one
// click gesture of one editor, and the Redux state is broadcast across tabs.
//
// - viewer: "3D" or the viewer key of the 2D editor instance that recorded it.
// - items: selection items (selectionSlice.selectedItems shape), nearest /
//   topmost first, one per annotation. An item may carry a `pickKey`: its
//   identity in the stack when it shares its id with another one (a painted
//   part and its host annotation, Features/meshPaint).
// - position: { x, y } client position of the click.
//
// The stack is only usable while the current selection is one of its items
// (getNextPickStackItem returns null otherwise), so any unrelated selection
// change makes it inert without having to clear it.

let _stack = null;

const getKey = (item) => item?.pickKey ?? item?.id;

export function setPickStack({ viewer, items, position }) {
  const seen = new Set();
  const uniqueItems = (items ?? []).filter((item) => {
    const key = getKey(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (uniqueItems.length === 0) {
    _stack = null;
    return;
  }
  _stack = { viewer, items: uniqueItems, position: position ?? null };
}

export function clearPickStack() {
  _stack = null;
}

export function getPickStack() {
  return _stack;
}

/**
 * The item to select after `currentId` in the stack (wrapping), or null when
 * there is nothing to cycle through: no stack for this viewer, fewer than two
 * items, or a current selection that is not part of the stack.
 *
 * @param {Object} params
 * @param {string} params.viewer
 * @param {string} params.currentId - id (or pickKey) of the single selected
 *   item.
 * @param {number} [params.direction=1] - 1 = next (deeper), -1 = previous.
 * @returns {{item: Object, position: {x: number, y: number} | null} | null}
 */
export function getNextPickStackItem({ viewer, currentId, direction = 1 }) {
  if (!_stack || _stack.viewer !== viewer) return null;
  const { items, position } = _stack;
  const count = items.length;
  if (count < 2) return null;
  const index = items.findIndex((item) => getKey(item) === currentId);
  if (index < 0) return null;
  const step = direction < 0 ? -1 : 1;
  return { item: items[(index + step + count) % count], position };
}
