import applyJoinAnnotationsService from "Features/annotations/services/applyJoinAnnotationsService";

// Persist merges computed with the rule of « Joindre » + « Fusionner si
// possible » (see applyJoinAnnotationsService, which batches them — together
// with the end moves of « Joindre » — in one transaction).
export default async function applyJoinAnnotationMergesService({
  merges,
  annotations,
  meterByPx,
  dispatch,
}) {
  const { ok, mergedCount } = await applyJoinAnnotationsService({
    merges,
    annotations,
    meterByPx,
    dispatch,
  });
  return { ok, mergedCount };
}
