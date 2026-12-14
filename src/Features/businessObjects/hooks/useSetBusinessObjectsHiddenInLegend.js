import { useDispatch } from "react-redux";

import { triggerBusinessObjectsUpdate } from "../businessObjectsSlice";

import db from "App/db/db";

// Flags / unflags several business objects `hiddenInLegend` at once (listing
// eye of the capture legend editor) — one batched write.
export default function useSetBusinessObjectsHiddenInLegend() {
  const dispatch = useDispatch();

  return async (businessObjectIds, hiddenInLegend) => {
    const ids = [...new Set(businessObjectIds ?? [])].filter(Boolean);
    if (ids.length === 0) return;
    await db.businessObjects.bulkUpdate(
      ids.map((id) => ({
        key: id,
        changes: { hiddenInLegend: Boolean(hiddenInLegend) },
      }))
    );
    dispatch(triggerBusinessObjectsUpdate());
  };
}
