// What a session drew, per annotation template: the annotations the relay
// created (`relayJobId`) on the session's listing + base map since it
// started.
//
//   annotations: rows of db.annotations (already limited to the listing)
//   templatesById: { [id]: annotationTemplate row }
//   → [{ listingId, listingName, annotationTemplateId, label, count, isNew }]
// `isNew`: the template itself was created by the relay during the session.
export default function computeDetectedTemplates({
  annotations,
  templatesById,
  listingId,
  listingName = null,
  baseMapId,
  startedAt,
}) {
  const since = startedAt ?? "";
  const countByTemplateId = new Map();
  for (const annotation of annotations ?? []) {
    if (
      !annotation ||
      annotation.deletedAt ||
      !annotation.relayJobId ||
      annotation.listingId !== listingId ||
      (baseMapId && annotation.baseMapId !== baseMapId) ||
      (annotation.createdAt ?? "") < since
    )
      continue;
    const key = annotation.annotationTemplateId ?? null;
    countByTemplateId.set(key, (countByTemplateId.get(key) ?? 0) + 1);
  }
  return [...countByTemplateId.entries()]
    .map(([annotationTemplateId, count]) => {
      const template = annotationTemplateId
        ? templatesById?.[annotationTemplateId]
        : null;
      return {
        listingId,
        listingName,
        annotationTemplateId,
        label: template?.label ?? null,
        count,
        isNew: Boolean(
          template?.relayJobId && (template.createdAt ?? "") >= since
        ),
      };
    })
    .sort(
      (a, b) =>
        b.count - a.count || (a.label ?? "").localeCompare(b.label ?? "")
    );
}
