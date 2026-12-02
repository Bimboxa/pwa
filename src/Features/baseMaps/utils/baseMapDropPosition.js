// Drop helpers of the base map lists (the "Fonds de plan" list and the
// BaseMaps module tree), where a base map row accepts three drops: BEFORE /
// AFTER (reorder, move to the folder) and INSIDE (the dragged base map
// becomes a version of the hovered one). Same pattern as BusinessObjectsTree.

export const DROP_POSITIONS = {
  BEFORE: "BEFORE",
  INSIDE: "INSIDE",
  AFTER: "AFTER",
};

// Sorting strategy that never shifts the rows: the hovered row must stay
// under the pointer to be a drop target of its own.
export const noShiftStrategy = () => null;

// Where the pointer sits in the hovered row. `allowInside: false` splits the
// row in two halves (rows that cannot receive the dragged item).
export function getDropPosition({ activatorEvent, delta, over }, options = {}) {
  const { allowInside = true } = options;
  const rect = over?.rect;
  const startY = activatorEvent?.clientY;
  if (!rect || !rect.height || !Number.isFinite(startY)) {
    return DROP_POSITIONS.BEFORE;
  }
  const ratio = (startY + (delta?.y ?? 0) - rect.top) / rect.height;
  if (!allowInside) {
    return ratio < 0.5 ? DROP_POSITIONS.BEFORE : DROP_POSITIONS.AFTER;
  }
  if (ratio < 0.25) return DROP_POSITIONS.BEFORE;
  if (ratio > 0.75) return DROP_POSITIONS.AFTER;
  return DROP_POSITIONS.INSIDE;
}

// Id of the row the dragged item must be inserted BEFORE (null = end of the
// group), for a BEFORE / AFTER drop on `overId`. `ids`: the group in display
// order.
export function getInsertBeforeId({ ids, draggedId, overId, position }) {
  const others = ids.filter((id) => id !== draggedId);
  const overIndex = others.indexOf(overId);
  if (overIndex === -1) return null;
  if (position === DROP_POSITIONS.AFTER) return others[overIndex + 1] ?? null;
  return overId;
}

// reorderBaseMapInListing takes a HOVERED row (moving down lands after it,
// moving up before it): the hovered id giving "insert before `beforeId`"
// inside the same group, or null when the item would not move.
export function getReorderHoverId({ ids, draggedId, beforeId }) {
  const oldIndex = ids.indexOf(draggedId);
  const others = ids.filter((id) => id !== draggedId);
  const newIndex = beforeId ? others.indexOf(beforeId) : others.length;
  if (oldIndex === -1 || newIndex === -1 || newIndex === oldIndex) return null;
  return newIndex > oldIndex ? others[newIndex - 1] : others[newIndex];
}

// Row decoration of the current drop target.
export function getDropIndicatorSx(position) {
  if (position === DROP_POSITIONS.INSIDE) {
    // Highlighted, hover included (the row sets its own hover background).
    return {
      bgcolor: "secondary.light",
      "&:hover": { bgcolor: "secondary.light" },
    };
  }
  if (position === DROP_POSITIONS.BEFORE) {
    return {
      boxShadow: (theme) => `inset 0 2px 0 ${theme.palette.secondary.main}`,
    };
  }
  if (position === DROP_POSITIONS.AFTER) {
    return {
      boxShadow: (theme) => `inset 0 -2px 0 ${theme.palette.secondary.main}`,
    };
  }
  return {};
}
