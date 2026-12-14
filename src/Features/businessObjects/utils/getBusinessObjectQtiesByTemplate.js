import accumulateAnnotationQties, {
  createEmptyQties,
} from "./accumulateAnnotationQties.js";
import { getLinkedTemplateIds } from "./linkedTemplateIds.js";
import { getQtyFormulaKey, getQtyFormulasByTemplateId } from "./qtyFormula.js";
import {
  getPaintedPartQtyAnnotation,
  getTemplatePaintedPartsByTemplateId,
} from "./businessObjectTemplatePaintedParts.js";

// Breakdown of a business object's quantities per annotation template, from
// the annotations feeding it (rel-linked and template-linked, see
// resolveBusinessObjectAnnotationLinks). Mesh cells are listed in their row
// but not counted (their parent is already counted).
// businessObject (optional): its custom quantity formulas are applied and
// its template links ("Lien par gabarit") flag the rows; a linked template
// without annotation gets an EMPTY row so the link stays visible.
// options.relAnnotationIds (optional Set): ids of the annotations linked by
// annotation (rels) — counted per row in relLinkedCount (null when the set
// is not given).
// options.paintedParts (optional): the painted parts in play
// (usePaintedPartsQties().parts) — the faces / edges painted with a template
// linked by template feed its row (businessObjectTemplatePaintedParts.js):
// counted in qties, listed in paintedParts / paintedAnnotations (the parts as
// pseudo annotations, for the formula variables), never in annotations.
// => [{annotationTemplateId, annotationsCount, annotations, formula,
//      isLinkedByTemplate, relLinkedCount, paintedParts, paintedAnnotations,
//      paintedFacesCount, paintedEdgesCount,
//      qties: {count, length, surface, formula?}}] in first-seen order;
// formula = the custom formula of the template, null when the default rule
// (the object's unit) applies.
export default function getBusinessObjectQtiesByTemplate(
  annotations,
  businessObject,
  { relAnnotationIds, paintedParts } = {}
) {
  const formulasByTemplateId = getQtyFormulasByTemplateId(businessObject);
  const linkedTemplateIds = getLinkedTemplateIds(businessObject);
  const linkedSet = new Set(linkedTemplateIds);
  const rowByTemplateId = new Map();

  function getRow(annotationTemplateId) {
    const key = getQtyFormulaKey(annotationTemplateId);
    if (!rowByTemplateId.has(key))
      rowByTemplateId.set(key, {
        annotationTemplateId: annotationTemplateId ?? null,
        annotationsCount: 0,
        annotations: [],
        formula: formulasByTemplateId?.[key]?.formula ?? null,
        isLinkedByTemplate: Boolean(
          annotationTemplateId && linkedSet.has(annotationTemplateId)
        ),
        relLinkedCount: relAnnotationIds ? 0 : null,
        paintedParts: [],
        paintedAnnotations: [],
        paintedFacesCount: 0,
        paintedEdgesCount: 0,
        qties: createEmptyQties(),
      });
    return rowByTemplateId.get(key);
  }

  (annotations ?? []).forEach((annotation) => {
    const row = getRow(annotation.annotationTemplateId);
    row.annotations.push(annotation);
    if (annotation.isMeshCell) return;
    row.annotationsCount += 1;
    if (relAnnotationIds?.has(annotation.id)) row.relLinkedCount += 1;
    accumulateAnnotationQties(row.qties, annotation, formulasByTemplateId);
  });

  // linked templates without annotation in play: empty row
  linkedTemplateIds.forEach((templateId) => getRow(templateId));

  // parts painted with a linked template
  const annotationById = {};
  (annotations ?? []).forEach((annotation) => {
    annotationById[annotation.id] = annotation;
  });
  Object.entries(
    getTemplatePaintedPartsByTemplateId(businessObject, paintedParts)
  ).forEach(([templateId, parts]) => {
    const row = getRow(templateId);
    parts.forEach((part) => {
      const pseudo = getPaintedPartQtyAnnotation(
        part,
        annotationById[part.hostAnnotationId]
      );
      row.paintedParts.push(part);
      row.paintedAnnotations.push(pseudo);
      if (part.partType === "FACE") row.paintedFacesCount += 1;
      if (part.partType === "EDGE") row.paintedEdgesCount += 1;
      accumulateAnnotationQties(row.qties, pseudo, formulasByTemplateId);
    });
  });

  return [...rowByTemplateId.values()];
}
