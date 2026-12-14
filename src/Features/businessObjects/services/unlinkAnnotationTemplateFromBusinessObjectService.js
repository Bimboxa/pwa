import db from "App/db/db";

import {
  isTemplateLinked,
  removeLinkedTemplateId,
} from "../utils/linkedTemplateIds";
import { removeTemplateView3d } from "../utils/templateView3d";

// Picking mode, "Gabarit" tool in the exclusion flavour: a click on an
// annotation removes the "Lien par gabarit" of its template from the
// business object (and the template's 3D display, which goes with the link).
// The exclusions of the template's annotations are left in place: moot
// without the link, they apply again if the template is linked back.
//
// The object row is re-read inside the transaction so two quick clicks
// cannot clobber each other's array.
// Returns {result: "unlinked" | "notLinked" | "noTemplate" | "skipped", label}.
export default async function unlinkAnnotationTemplateFromBusinessObjectService({
  businessObject,
  annotationId,
}) {
  const annotation = await db.annotations.get(annotationId);
  if (!annotation || annotation.deletedAt) return { result: "skipped" };
  const annotationTemplateId = annotation.annotationTemplateId;
  if (!annotationTemplateId) return { result: "noTemplate" };
  const template = await db.annotationTemplates.get(annotationTemplateId);
  const label = template?.label;

  return db.transaction("rw", db.businessObjects, async () => {
    const current = await db.businessObjects.get(businessObject.id);
    if (!current || current.deletedAt) return { result: "skipped" };
    if (!isTemplateLinked(current, annotationTemplateId))
      return { result: "notLinked", label };
    await db.businessObjects.update(current.id, {
      linkedTemplateIds: removeLinkedTemplateId(current, annotationTemplateId),
      templateViews3d: removeTemplateView3d(
        current.templateViews3d,
        annotationTemplateId
      ),
    });
    return { result: "unlinked", label };
  });
}
