import { getLinkedTemplateIds } from "./linkedTemplateIds.js";

// Painted parts ("Pinceau", db.meshPaints) feeding a business object through
// its template links ("Lien par gabarit", businessObject.linkedTemplateIds):
// a template linked as a whole brings its annotations AND the faces / edges
// painted with it — the same total as the template's row in the annotation
// lists (mergePaintedQtiesIntoTemplateQties).
//
// Only the template link brings them (a painted part is not an annotation:
// no rel, no exclusion), and the PAINTING template decides — the host's own
// links are ignored, so a painted face counts beside its host when both
// templates are linked to the object.
//
// paintedParts: resolvePaintedParts items (usePaintedPartsQties().parts —
// the caller applies the scope / base map filters); only the counted parts
// with a quantity are kept.
// => {[annotationTemplateId]: [part]} — linked templates with a part only.
export function getTemplatePaintedPartsByTemplateId(
  businessObject,
  paintedParts
) {
  const byTemplateId = {};
  if (!paintedParts?.length) return byTemplateId;
  const linkedSet = new Set(getLinkedTemplateIds(businessObject));
  if (linkedSet.size === 0) return byTemplateId;
  paintedParts.forEach((part) => {
    if (!part?.isCounted || !part.qtiesEnabled) return;
    const templateId = part.annotationTemplateId;
    if (!templateId || !linkedSet.has(templateId)) return;
    (byTemplateId[templateId] ??= []).push(part);
  });
  return byTemplateId;
}

// A painted part as a pseudo annotation for accumulateAnnotationQties: its
// own surface / length under the PAINTING template (whose custom formula
// applies), never a unit. host (optional): its annotation, for H.
export function getPaintedPartQtyAnnotation(part, host) {
  return {
    id: part.id,
    annotationTemplateId: part.annotationTemplateId,
    height: host?.height,
    qties: {
      enabled: true,
      count: 0,
      surface: Number.isFinite(part.surface) ? part.surface : 0,
      length: Number.isFinite(part.length) ? part.length : 0,
    },
  };
}

// Count line of a template row (getBusinessObjectQtiesByTemplate):
// "2 annotations", "1 annotation du gabarit · 12 arêtes peintes",
// "3 faces peintes" (painted parts only). suffix: appended to the
// annotations count.
export function getTemplateRowCountLabel(row, suffix = "") {
  const count = row?.annotationsCount ?? 0;
  const faces = row?.paintedFacesCount ?? 0;
  const edges = row?.paintedEdgesCount ?? 0;
  const items = [];
  if (count > 0 || faces + edges === 0)
    items.push(`${count} annotation${count > 1 ? "s" : ""}${suffix}`);
  if (faces > 0)
    items.push(
      `${faces} face${faces > 1 ? "s" : ""} peinte${faces > 1 ? "s" : ""}`
    );
  if (edges > 0)
    items.push(
      `${edges} arête${edges > 1 ? "s" : ""} peinte${edges > 1 ? "s" : ""}`
    );
  return items.join(" · ");
}
