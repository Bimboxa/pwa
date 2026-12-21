// Key of the "no group" bucket in the per-group breakdowns (an annotation
// without annotationGroupId, or pointing at a deleted group).
export const NO_ANNOTATION_GROUP_KEY = "";

// Bucket key of an annotation: its group id when that group still exists
// (`groupIdSet` given), else the "no group" key. Without `groupIdSet` the
// stored id is trusted.
export function getAnnotationGroupKey(annotation, groupIdSet) {
  const groupId = annotation?.annotationGroupId;
  if (!groupId) return NO_ANNOTATION_GROUP_KEY;
  if (groupIdSet && !groupIdSet.has(groupId)) return NO_ANNOTATION_GROUP_KEY;
  return groupId;
}
