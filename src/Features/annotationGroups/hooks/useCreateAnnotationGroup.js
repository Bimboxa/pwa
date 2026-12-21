import { useDispatch, useSelector } from "react-redux";
import { nanoid } from "@reduxjs/toolkit";
import { generateKeyBetween } from "fractional-indexing";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import db from "App/db/db";

import sortAnnotationGroups from "../utils/sortAnnotationGroups";

// Creates a group at the end of the selected scope's list. `annotationIds`
// (optional): annotations moved into the new group, in the same transaction.
export default function useCreateAnnotationGroup() {
  const dispatch = useDispatch();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);

  return async ({ name, annotationIds } = {}) => {
    const trimmed = String(name ?? "").trim();
    if (!trimmed || !scopeId) return null;

    const group = { id: nanoid(), projectId, scopeId, name: trimmed };

    await db.transaction(
      "rw",
      [db.annotationGroups, db.annotations],
      async () => {
        const existing = sortAnnotationGroups(
          (
            await db.annotationGroups.where("scopeId").equals(scopeId).toArray()
          ).filter((r) => !r.deletedAt && r.orderIndex != null)
        );
        const lastIndex = existing.length
          ? existing[existing.length - 1].orderIndex
          : null;
        group.orderIndex = generateKeyBetween(lastIndex, null);
        await db.annotationGroups.add(group);
        if (annotationIds?.length) {
          await db.annotations.bulkUpdate(
            annotationIds.map((id) => ({
              key: id,
              changes: { annotationGroupId: group.id },
            }))
          );
        }
      }
    );

    if (annotationIds?.length) dispatch(triggerAnnotationsUpdate());
    return group;
  };
}
