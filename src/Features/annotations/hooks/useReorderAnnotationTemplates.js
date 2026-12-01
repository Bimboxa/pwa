import { useCallback } from "react";
import { useDispatch } from "react-redux";

import { triggerAnnotationTemplatesUpdate } from "Features/annotations/annotationsSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";

import db from "App/db/db";

import buildAnnotationTemplateGroupItems from "../utils/buildAnnotationTemplateGroupItems";
import computeAnnotationTemplatesReorder from "../utils/computeAnnotationTemplatesReorder";
import writeAnnotationTemplateGroups from "../services/writeAnnotationTemplateGroups";

// ---------------------------------------------------------------------------
// useReorderAnnotationTemplates — dnd-kit drag-end handler of the template
// lists (PopperMapListings, Dessin left panel), see
// ListAnnotationTemplatesGrouped.
//
// - a group header moves its whole group;
// - a template moves alone, joining / leaving a group depending on where it
//   lands (see computeAnnotationTemplatesReorder).
//
// The drop is resolved against the FULL sorted template list of the listing
// (not a SELECT-filtered view) plus its empty groups, so the regenerated
// orderIndex keys cover every template. All template writes go through one
// Dexie transaction and a single dispatch. The group order is saved in the
// listing registry (`listing.annotationTemplateGroups`).
// ---------------------------------------------------------------------------

export default function useReorderAnnotationTemplates() {
  const dispatch = useDispatch();

  return useCallback(
    async (event, annotationTemplates, listingId) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const _listingId = listingId ?? annotationTemplates?.[0]?.listingId;
      const listing = _listingId ? await db.listings.get(_listingId) : null;

      const items = buildAnnotationTemplateGroupItems(
        annotationTemplates,
        listing?.annotationTemplateGroups
      );
      const result = computeAnnotationTemplatesReorder(
        items,
        active.id,
        over.id
      );
      if (!result) return;

      const { templateUpdates, groups } = result;

      if (templateUpdates.length > 0) {
        await db.transaction("rw", db.annotationTemplates, async () => {
          await Promise.all(
            templateUpdates.map(({ id, ...updates }) =>
              db.annotationTemplates.update(id, updates)
            )
          );
        });
      }
      if (listing) await writeAnnotationTemplateGroups(listing, groups);

      if (templateUpdates.length > 0) {
        dispatch(triggerEntitiesTableUpdate("annotationTemplates"));
        dispatch(triggerAnnotationTemplatesUpdate());
      }
    },
    [dispatch]
  );
}
