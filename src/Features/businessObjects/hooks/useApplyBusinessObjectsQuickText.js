import { useDispatch } from "react-redux";

import {
  triggerBusinessObjectsUpdate,
  triggerRelsBusinessObjectAnnotationUpdate,
} from "../businessObjectsSlice";

import applyBusinessObjectsQuickEditService from "../services/applyBusinessObjectsQuickEditService";
import syncMainAnnotationLabelsService from "../services/syncMainAnnotationLabelsService";

// Saves the diff of the « Création rapide » text
// (buildBusinessObjectsQuickTextDiff) in `listing`: the new objects, then the
// patches of the existing ones, in one transaction. The new objects take the
// ids of `listing` — the diff may have been built before the listing existed.
// Returns the created objects.
export default function useApplyBusinessObjectsQuickText() {
  const dispatch = useDispatch();

  return async (diff, { listing }) => {
    const { updates } = diff.plan;
    const additions = diff.plan.additions.map((row) => ({
      ...row,
      listingId: listing.id,
      projectId: listing.projectId,
      scopeId: listing.scopeId,
    }));

    await applyBusinessObjectsQuickEditService({
      plan: { additions, updates, deletionIds: [] },
    });

    // renamed objects: write the new name into their main annotations
    const renames = updates.filter(({ patch }) => patch?.label != null);
    for (const { id, patch } of renames) {
      await syncMainAnnotationLabelsService({
        businessObjectId: id,
        label: patch.label,
      });
    }

    dispatch(triggerBusinessObjectsUpdate());
    if (renames.length > 0)
      dispatch(triggerRelsBusinessObjectAnnotationUpdate());

    return additions;
  };
}
