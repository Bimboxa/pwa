import { generateKeyBetween } from "fractional-indexing";

import db from "App/db/db";

// Moves one group of an ordered list: `orderedGroups` is the list AFTER the
// move, `movedId` the group that changed place. Only that group is written,
// with a fractional index between its new neighbours; when the neighbours
// carry no usable index (legacy / duplicated keys), the whole list is
// re-ranked in one transaction.
export default function useReorderAnnotationGroups() {
  return async (orderedGroups, movedId) => {
    const index = orderedGroups.findIndex((g) => g.id === movedId);
    if (index === -1) return;
    const prev = orderedGroups[index - 1]?.orderIndex ?? null;
    const next = orderedGroups[index + 1]?.orderIndex ?? null;

    const neighboursRanked =
      (index === 0 || prev != null) &&
      (index === orderedGroups.length - 1 || next != null) &&
      (prev == null || next == null || prev < next);

    if (neighboursRanked) {
      await db.annotationGroups.update(movedId, {
        orderIndex: generateKeyBetween(prev, next),
      });
      return;
    }

    let last = null;
    const updates = orderedGroups.map((group) => {
      last = generateKeyBetween(last, null);
      return { key: group.id, changes: { orderIndex: last } };
    });
    await db.annotationGroups.bulkUpdate(updates);
  };
}
