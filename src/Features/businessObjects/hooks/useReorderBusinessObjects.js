import { useDispatch } from "react-redux";

import { triggerBusinessObjectsUpdate } from "../businessObjectsSlice";

import { generateNKeysBetween } from "fractional-indexing";

import db from "App/db/db";

export default function useReorderBusinessObjects() {
  const dispatch = useDispatch();

  // Rewrites the fractional sortIndex of a whole sibling group, in the given
  // order, under `parentId` (one batch). Used when the keys of the group
  // can't host a new key in between (duplicated / legacy keys).
  const reorder = async (businessObjectIds, { parentId }) => {
    const keys = generateNKeysBetween(null, null, businessObjectIds.length);
    await db.businessObjects.bulkUpdate(
      businessObjectIds.map((id, i) => ({
        key: id,
        changes: { parentId: parentId ?? null, sortIndex: keys[i] },
      }))
    );
    dispatch(triggerBusinessObjectsUpdate());
  };

  return reorder;
}
