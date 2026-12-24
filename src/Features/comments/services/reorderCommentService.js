import { arrayMove } from "@dnd-kit/sortable";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";

import db from "App/db/db";

// Moves the comment `activeId` to the place of `overId` in `comments` (the
// comments of ONE listing, in reading order). The order is the fractional
// `sortIndex`: one write — a key between the two new neighbours. When those
// neighbours cannot frame a key (missing, equal or invalid sort indexes, e.g.
// seeded rows), the sort index of every comment is rewritten, in one
// transaction.
export default async function reorderCommentService({
  comments,
  activeId,
  overId,
}) {
  const oldIndex = comments.findIndex((c) => c.id === activeId);
  const newIndex = comments.findIndex((c) => c.id === overId);
  if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;

  const moved = arrayMove(comments, oldIndex, newIndex);
  const hasPrev = newIndex > 0;
  const hasNext = newIndex < moved.length - 1;
  const prev = hasPrev ? moved[newIndex - 1].sortIndex : null;
  const next = hasNext ? moved[newIndex + 1].sortIndex : null;

  let sortIndex = null;
  const framed =
    (!hasPrev || typeof prev === "string") &&
    (!hasNext || typeof next === "string") &&
    (!hasPrev || !hasNext || prev < next);
  if (framed) {
    try {
      sortIndex = generateKeyBetween(prev, next);
    } catch {
      sortIndex = null;
    }
  }

  if (sortIndex) {
    await db.comments.update(activeId, { sortIndex });
    return;
  }

  const keys = generateNKeysBetween(null, null, moved.length);
  await db.transaction("rw", db.comments, async () => {
    for (let i = 0; i < moved.length; i++) {
      await db.comments.update(moved[i].id, { sortIndex: keys[i] });
    }
  });
}
