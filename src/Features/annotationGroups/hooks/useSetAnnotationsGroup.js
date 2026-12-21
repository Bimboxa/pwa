import useUpdateAnnotations from "Features/annotations/hooks/useUpdateAnnotations";

// Moves annotations into a group (`groupId` null = out of any group). An
// annotation belongs to at most one group.
export default function useSetAnnotationsGroup() {
  const updateAnnotations = useUpdateAnnotations();

  return async (annotationIds, groupId) => {
    if (!annotationIds?.length) return;
    await updateAnnotations(
      annotationIds.map((id) => ({ id, annotationGroupId: groupId ?? null }))
    );
  };
}
