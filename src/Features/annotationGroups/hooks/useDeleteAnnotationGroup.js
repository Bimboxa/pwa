import db from "App/db/db";

// Deletes a group (soft delete). Its annotations are left untouched: an
// annotationGroupId pointing at a deleted group reads as "no group"
// (getAnnotationGroupKey), so nothing has to be rewritten.
export default function useDeleteAnnotationGroup() {
  return async (groupId) => {
    if (!groupId) return;
    await db.annotationGroups.delete(groupId);
  };
}
