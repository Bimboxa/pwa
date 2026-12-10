import db from "App/db/db";

import {
  addLinkedTemplateIds,
  isTemplateLinked,
} from "../utils/linkedTemplateIds";

// Picking mode with "Lien par gabarit" on: a click on an annotation links
// the WHOLE template of the annotation to the business object
// (businessObject.linkedTemplateIds, see utils/linkedTemplateIds). Never
// unlinks: a template already linked is left as is.
//
// The object row is re-read inside the transaction so two quick clicks
// cannot clobber each other's array.
// Returns {result: "linked" | "already" | "noTemplate" | "skipped", label}.
export default async function linkAnnotationTemplateToBusinessObjectService({
  businessObject,
  annotationId,
}) {
  const annotation = await db.annotations.get(annotationId);
  if (!annotation || annotation.deletedAt) return { result: "skipped" };
  const annotationTemplateId = annotation.annotationTemplateId;
  if (!annotationTemplateId) return { result: "noTemplate" };
  const template = await db.annotationTemplates.get(annotationTemplateId);
  if (!template || template.deletedAt) return { result: "noTemplate" };
  const label = template.label;

  return db.transaction("rw", db.businessObjects, async () => {
    const current = await db.businessObjects.get(businessObject.id);
    if (!current || current.deletedAt) return { result: "skipped" };
    if (isTemplateLinked(current, annotationTemplateId))
      return { result: "already", label };
    await db.businessObjects.update(current.id, {
      linkedTemplateIds: addLinkedTemplateIds(current, [annotationTemplateId]),
    });
    return { result: "linked", label };
  });
}
