import buildBusinessObjectsTree from "./buildBusinessObjectsTree.js";
import { getLinkedTemplateIds } from "./linkedTemplateIds.js";
import { getExcludedAnnotationIds } from "./excludedAnnotationIds.js";

// Index of the legend styles of ONE business objects listing (the legend of
// the editors, viewers.legendListingId): which objects' styles apply to an
// annotation. Same link rule as resolveBusinessObjectAnnotationLinks — the
// rel-linked annotations ∪ the annotations of the templates linked by
// template, minus each object's exclusions — but resolved lazily per
// annotation (getBusinessObjectLegendLayers), so the index does not depend on
// the annotations in play.
//
// Only DIRECT links count: an annotation linked to a sub-object does not take
// its parents' styles. Title rows carry no style.
//
// businessObjects: the live objects of the listing; rels: its live
// relsBusinessObjectAnnotation rows.
// => {styles: [{businessObjectId, label, color, fillType}] (tree order),
//     nodes: [{businessObjectId, label, parentId, isHeader, hiddenInLegend}]
//       — every object, titles included, in tree order (legend block:
//       parents of the listed objects, buildBusinessObjectLegendItems);
//       isHeader: a title or a unit-less row — a legend group title when it
//       is only the parent of listed objects,
//     styleIndexesByAnnotationId: Map<annotationId, number[]>,
//     templateEntriesByTemplateId: Map<templateId, [{index, excludedIds}]>}
export default function buildBusinessObjectLegendIndex({
  businessObjects,
  rels,
} = {}) {
  const styles = [];
  const nodes = [];
  const indexByObjectId = new Map();
  const templateEntriesByTemplateId = new Map();

  buildBusinessObjectsTree(businessObjects ?? []).forEach(
    ({ businessObject }) => {
      nodes.push({
        businessObjectId: businessObject.id,
        label: businessObject.label ?? "",
        parentId: businessObject.parentId ?? null,
        isHeader: Boolean(businessObject.isTitle) || !businessObject.unit,
        hiddenInLegend: Boolean(businessObject.hiddenInLegend),
      });
      if (businessObject.isTitle) return;
      const index = styles.length;
      indexByObjectId.set(businessObject.id, index);
      styles.push({
        businessObjectId: businessObject.id,
        label: businessObject.label,
        color: businessObject.color,
        fillType: businessObject.fillType,
      });

      const templateIds = getLinkedTemplateIds(businessObject);
      if (templateIds.length === 0) return;
      const excludedIds = new Set(getExcludedAnnotationIds(businessObject));
      templateIds.forEach((templateId) => {
        if (!templateEntriesByTemplateId.has(templateId))
          templateEntriesByTemplateId.set(templateId, []);
        templateEntriesByTemplateId
          .get(templateId)
          .push({ index, excludedIds });
      });
    }
  );

  const styleIndexesByAnnotationId = new Map();
  (rels ?? []).forEach((rel) => {
    const index = indexByObjectId.get(rel.businessObjectId);
    if (index === undefined) return;
    const indexes = styleIndexesByAnnotationId.get(rel.annotationId);
    if (!indexes) styleIndexesByAnnotationId.set(rel.annotationId, [index]);
    else if (!indexes.includes(index)) indexes.push(index);
  });

  return {
    styles,
    nodes,
    styleIndexesByAnnotationId,
    templateEntriesByTemplateId,
  };
}

// Legend styles applying to an annotation, in tree order of their objects
// ([{businessObjectId, label, color, fillType}]); null when the annotation
// feeds no object of the listing.
export function getBusinessObjectLegendLayers(index, annotation) {
  if (!index || !annotation) return null;
  const indexes = new Set(
    index.styleIndexesByAnnotationId.get(annotation.id) ?? []
  );
  // template expansion: mesh cells and templateless annotations never feed
  // an object by template (see resolveBusinessObjectAnnotationLinks)
  if (!annotation.isMeshCell && annotation.annotationTemplateId) {
    const entries = index.templateEntriesByTemplateId.get(
      annotation.annotationTemplateId
    );
    entries?.forEach((entry) => {
      if (!entry.excludedIds.has(annotation.id)) indexes.add(entry.index);
    });
  }
  if (indexes.size === 0) return null;
  return [...indexes].sort((a, b) => a - b).map((i) => index.styles[i]);
}
