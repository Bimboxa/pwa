import db from "App/db/db";

// Renames a group (an empty name is ignored).
export default function useUpdateAnnotationGroup() {
  return async (groupId, { name } = {}) => {
    const trimmed = String(name ?? "").trim();
    if (!groupId || !trimmed) return;
    await db.annotationGroups.update(groupId, { name: trimmed });
  };
}
