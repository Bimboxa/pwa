import accumulateAnnotationQties, {
  createEmptyQties,
} from "./accumulateAnnotationQties.js";
import resolveBusinessObjectAnnotationLinks from "./resolveBusinessObjectAnnotationLinks.js";
import { getQtyFormulasByTemplateId } from "./qtyFormula.js";
import { getEffectivePartLinks } from "./businessObjectPartLinks.js";
import {
  getPaintedPartQtyAnnotation,
  getTemplatePaintedPartsByTemplateId,
} from "./businessObjectTemplatePaintedParts.js";
import { getAnnotationGroupKey } from "../../annotationGroups/utils/annotationGroupKeys.js";

// Rolls up the quantities of every business object from the annotations
// feeding it: the rel-linked ones and, for the objects linked to whole
// annotation templates (businessObject.linkedTemplateIds), every annotation
// of those templates — one count per annotation whatever the number of links
// (resolveBusinessObjectAnnotationLinks). No hierarchical aggregation (v1):
// an object only counts its own annotations. Mesh cells are skipped — their
// parent is already counted.
//
// Pure: the caller decides which annotations are in play, so the same rule
// serves the whole scope (useBusinessObjectQties) and a single base map (the
// SCOPE module recap).
//
// rels: [relBusinessObjectAnnotation], annotations: [annotation with .qties],
// businessObjects (optional): the objects, for their custom quantity formulas
// per annotation template (businessObject.qtyFormulas) AND their template
// links — a caller omitting them falls back to the rels and the unit rule.
// partLinks (optional): the measured "Lien par partie" rows of the objects
// (useBusinessObjectPartLinks: [{id, businessObjectId, annotationId, mode,
// partType, surface, length, counted}]). Per object and precedence rule
// (businessObjectPartLinks.js): an INCLUDE part adds its surface / length
// when its host annotation does not already feed the object, an EXCLUDE part
// subtracts them when it does. A part never counts as a unit; a custom
// formula of the host's template applies to it (S / L of the part alone).
// paintedParts (optional): the painted parts in play ("Pinceau",
// usePaintedPartsQties().parts — the caller filters them like its
// annotations). A template linked as a whole also brings the faces / edges
// painted with it (businessObjectTemplatePaintedParts.js): their surface /
// length, never a unit, the template's custom formula applied.
// annotationGroups (optional): the annotation groups of the scope
// (Features/annotationGroups). An object flagged `splitByGroup`
// ("Décomposer par groupe") also gets its quantities broken down per group
// of its annotations, and so do its DESCENDANTS (a flagged title row shows
// the breakdown of the rows under it, getBusinessObjectGroupSections) —
// qtiesByGroupKeyByObjectId[objectId][groupKey] =
// {count, length, surface, formula?}, groupKey = the group id, or
// NO_ANNOTATION_GROUP_KEY for the annotations without group (or whose group
// is not in `annotationGroups`; a caller omitting the groups trusts the
// stored ids). Parts and painted parts go to the group of their host
// annotation. Same rule per bucket as for the object — a constant formula
// (hand-entered quantity of a template) therefore counts once in EACH group
// holding annotations of that template.
// => {qtiesByObjectId, annotationsByObjectId, mainRelsByObjectId,
//     mainAnnotationsByObjectId, partsByObjectId, paintedPartsByObjectId,
//     qtiesByGroupKeyByObjectId} —
// paintedPartsByObjectId: the painted parts counted per object; mainRels /
// mainAnnotations hold the objects' MAIN annotations (rels flagged isMain;
// one per base map, or several when the listing allows it —
// allowsMultipleLocationAnnotations); partsByObjectId the part links that
// count: [{part, sign: 1 | -1}].
export default function computeBusinessObjectQties({
  rels,
  annotations,
  businessObjects,
  partLinks,
  paintedParts,
  annotationGroups,
} = {}) {
  // "Décomposer par groupe": per-group buckets of the flagged objects
  // (the flagged objects and their descendants: the breakdown of a title is
  // read on the rows under it)
  const objectById = new Map(
    (businessObjects ?? []).map((businessObject) => [
      businessObject.id,
      businessObject,
    ])
  );
  const isSplitByGroup = (businessObject) => {
    const visited = new Set(); // cycle guard
    let current = businessObject;
    while (current && !visited.has(current.id)) {
      if (current.splitByGroup) return true;
      visited.add(current.id);
      current = objectById.get(current.parentId);
    }
    return false;
  };
  const splitObjectIdSet = new Set(
    (businessObjects ?? [])
      .filter(isSplitByGroup)
      .map((businessObject) => businessObject.id)
  );
  const groupIdSet = annotationGroups
    ? new Set(annotationGroups.map((group) => group.id))
    : null;
  const qtiesByGroupKeyByObjectId = {};
  // bucket of `annotation`'s group for the object, null when not split
  const getGroupQties = (objectId, annotation) => {
    if (!splitObjectIdSet.has(objectId)) return null;
    const byGroupKey = (qtiesByGroupKeyByObjectId[objectId] ??= {});
    const groupKey = getAnnotationGroupKey(annotation, groupIdSet);
    return (byGroupKey[groupKey] ??= createEmptyQties());
  };

  const formulasByObjectId = {};
  (businessObjects ?? []).forEach((businessObject) => {
    const formulas = getQtyFormulasByTemplateId(businessObject);
    if (formulas) formulasByObjectId[businessObject.id] = formulas;
  });
  const { rowsByObjectId } = resolveBusinessObjectAnnotationLinks({
    rels,
    annotations,
    businessObjects,
  });

  const qtiesByObjectId = {};
  const annotationsByObjectId = {};
  const mainRelsByObjectId = {};
  const mainAnnotationsByObjectId = {};

  Object.entries(rowsByObjectId).forEach(([objectId, rows]) => {
    rows.forEach(({ annotation, rel }) => {
      if (rel?.isMain) {
        if (!mainRelsByObjectId[objectId]) {
          mainRelsByObjectId[objectId] = [];
          mainAnnotationsByObjectId[objectId] = [];
        }
        mainRelsByObjectId[objectId].push(rel);
        mainAnnotationsByObjectId[objectId].push(annotation);
      }
      // Mesh cells are children of a parent annotation that is already
      // counted; skip them so quantities are not double-counted.
      if (annotation.isMeshCell) return;

      if (!qtiesByObjectId[objectId]) {
        qtiesByObjectId[objectId] = createEmptyQties();
        annotationsByObjectId[objectId] = [];
      }
      annotationsByObjectId[objectId].push(annotation);

      accumulateAnnotationQties(
        qtiesByObjectId[objectId],
        annotation,
        formulasByObjectId[objectId]
      );
      const groupQties = getGroupQties(objectId, annotation);
      if (groupQties)
        accumulateAnnotationQties(
          groupQties,
          annotation,
          formulasByObjectId[objectId]
        );
    });
  });

  // "Lien par partie": faces / edges added to, or taken out of, an object
  const partsByObjectId = {};
  // hosts of the INCLUDED parts of an object and of its painted parts (SOLO
  // target of an object fed by parts only — not linked annotations: no
  // count, no chip)
  const partHostsByObjectId = {};
  if (partLinks?.length) {
    const annotationById = {};
    (annotations ?? []).forEach((annotation) => {
      annotationById[annotation.id] = annotation;
    });
    const partLinksByObjectId = {};
    partLinks.forEach((part) => {
      (partLinksByObjectId[part.businessObjectId] ??= []).push(part);
    });
    Object.entries(partLinksByObjectId).forEach(([objectId, parts]) => {
      const wholeIdSet = new Set(
        (rowsByObjectId[objectId] ?? []).map(({ annotation }) => annotation.id)
      );
      const effective = getEffectivePartLinks(
        // a part whose host is out of play (other base map, hidden scope)
        // is out of play too
        parts.filter((part) => annotationById[part.annotationId]),
        wholeIdSet
      );
      if (effective.length === 0) return;
      partsByObjectId[objectId] = effective;
      if (!qtiesByObjectId[objectId]) {
        qtiesByObjectId[objectId] = createEmptyQties();
        annotationsByObjectId[objectId] = [];
      }
      effective.forEach(({ part, sign }) => {
        const host = annotationById[part.annotationId];
        if (sign > 0) {
          const hosts = (partHostsByObjectId[objectId] ??= []);
          if (!hosts.includes(host)) hosts.push(host);
        }
        // the part as a pseudo annotation: its own surface / length, no unit
        const partStats = accumulateAnnotationQties(
          createEmptyQties(),
          {
            annotationTemplateId: host.annotationTemplateId,
            height: host.height,
            qties: {
              enabled: true,
              count: 0,
              surface: part.surface ?? 0,
              length: part.length ?? 0,
            },
          },
          formulasByObjectId[objectId]
        );
        mergeSignedQties(qtiesByObjectId[objectId], partStats, sign);
        const groupQties = getGroupQties(objectId, host);
        if (groupQties) mergeSignedQties(groupQties, partStats, sign);
      });
    });
  }

  // "Lien par gabarit": the parts painted with a linked template
  const paintedPartsByObjectId = {};
  if (paintedParts?.length) {
    const annotationById = {};
    (annotations ?? []).forEach((annotation) => {
      annotationById[annotation.id] = annotation;
    });
    (businessObjects ?? []).forEach((businessObject) => {
      const parts = Object.values(
        getTemplatePaintedPartsByTemplateId(businessObject, paintedParts)
      ).flat();
      if (parts.length === 0) return;
      const objectId = businessObject.id;
      paintedPartsByObjectId[objectId] = parts;
      if (!qtiesByObjectId[objectId]) {
        qtiesByObjectId[objectId] = createEmptyQties();
        annotationsByObjectId[objectId] = [];
      }
      parts.forEach((part) => {
        const host = annotationById[part.hostAnnotationId];
        // SOLO target of an object fed by painted parts only
        if (host) {
          const hosts = (partHostsByObjectId[objectId] ??= []);
          if (!hosts.includes(host)) hosts.push(host);
        }
        accumulateAnnotationQties(
          qtiesByObjectId[objectId],
          getPaintedPartQtyAnnotation(part, host),
          formulasByObjectId[objectId]
        );
        const groupQties = getGroupQties(objectId, host);
        if (groupQties)
          accumulateAnnotationQties(
            groupQties,
            getPaintedPartQtyAnnotation(part, host),
            formulasByObjectId[objectId]
          );
      });
    });
  }

  return {
    qtiesByObjectId,
    annotationsByObjectId,
    mainRelsByObjectId,
    mainAnnotationsByObjectId,
    partsByObjectId,
    partHostsByObjectId,
    paintedPartsByObjectId,
    qtiesByGroupKeyByObjectId,
  };
}

// stats += sign × partStats (raw quantities and formula share). A constant
// formula is a hand-entered value for the whole template: a part never
// changes it.
function mergeSignedQties(stats, partStats, sign) {
  stats.length += sign * partStats.length;
  stats.surface += sign * partStats.surface;
  const formula = partStats.formula;
  if (!formula || formula.constantKeys) return;
  if (!stats.formula) stats.formula = { value: 0, ...createEmptyQties() };
  stats.formula.value += sign * formula.value;
  stats.formula.length += sign * formula.length;
  stats.formula.surface += sign * formula.surface;
}
