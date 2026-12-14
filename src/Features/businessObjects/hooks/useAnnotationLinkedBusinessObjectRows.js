import { useMemo } from "react";
import { useSelector } from "react-redux";

import useBusinessObjects from "./useBusinessObjects";
import useRelsBusinessObjectAnnotation from "./useRelsBusinessObjectAnnotation";

import buildBusinessObjectsTree, {
  getBusinessObjectsTreeDisplayMeta,
} from "../utils/buildBusinessObjectsTree";
import getBusinessObjectTypeOfListing from "../utils/getBusinessObjectTypeOfListing";
import getBusinessObjectQtyLabel from "../utils/getBusinessObjectQtyLabel";
import { getQtyFormulasByTemplateId } from "../utils/qtyFormula";
import accumulateAnnotationQties, {
  createEmptyQties,
} from "../utils/accumulateAnnotationQties";
import { isTemplateLinked } from "../utils/linkedTemplateIds";
import { isAnnotationExcluded } from "../utils/excludedAnnotationIds";
import compareSortIndex from "../utils/compareSortIndex";

const EMPTY = [];

// Business objects (types with quantities, every module) ONE annotation
// feeds — by rel or by its template's link, exclusions honoured —, as
// display rows for the map hover tooltip:
// [{id, number, label, qtyLabel, depth}], ordered like the quantities tree
// (listings by rank, then the depth-first walk of each listing: sortIndex
// under each parent). `depth` counts the ancestors that are rows too, so a
// child indents under its parent only when the parent is listed.
// `number` is the tree numbering of the listing (autoNumbering types) or
// the stored code; `qtyLabel` is the annotation's quantity in the object's
// unit (the object's formula for the template when defined, else the unit's
// default rule). `qties` are the annotation's quantities computed by the
// caller (the hovered annotation carries none). Returns EMPTY without link.
export default function useAnnotationLinkedBusinessObjectRows({
  annotation,
  qties,
} = {}) {
  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  const listingsById = useSelector((s) => s.listings.listingsById);

  const { value: scopeObjects } = useBusinessObjects({
    scopeId: annotation ? selectedScopeId : null,
  });
  const { value: rels } = useRelsBusinessObjectAnnotation({
    annotationId: annotation?.id,
  });

  return useMemo(() => {
    if (!annotation || !scopeObjects?.length) return EMPTY;
    const annotationWithQties = { ...annotation, qties };
    const relObjectIds = new Set((rels ?? []).map((r) => r.businessObjectId));

    // objects fed by the annotation, with their listing type
    const fed = scopeObjects.filter((o) => {
      const type = getBusinessObjectTypeOfListing(listingsById?.[o.listingId]);
      if (!type.features?.quantities) return false;
      if (relObjectIds.has(o.id)) return true;
      return (
        isTemplateLinked(o, annotation.annotationTemplateId) &&
        !isAnnotationExcluded(o, annotation.id)
      );
    });
    if (fed.length === 0) return EMPTY;

    // per listing (rank order): tree position of each object, and its
    // numbering (tree numbering when the type auto-numbers, else the code)
    const fedIds = new Set(fed.map((o) => o.id));
    const numberById = {};
    const orderById = {};
    const depthById = {};
    let order = 0;
    [...new Set(fed.map((o) => o.listingId))]
      .sort((a, b) =>
        compareSortIndex(listingsById?.[a]?.rank, listingsById?.[b]?.rank)
      )
      .forEach((listingId) => {
        const type = getBusinessObjectTypeOfListing(listingsById?.[listingId]);
        const listingObjects = scopeObjects.filter(
          (o) => o.listingId === listingId
        );
        const flat = buildBusinessObjectsTree(listingObjects);
        const meta = type.features?.autoNumbering
          ? getBusinessObjectsTreeDisplayMeta(flat)
          : null;
        const fedDepthStack = []; // per tree depth: fed ancestors count
        flat.forEach(({ businessObject, depth }, i) => {
          const id = businessObject.id;
          orderById[id] = order++;
          numberById[id] = meta
            ? (meta[i]?.number ?? null)
            : businessObject.code || null;
          fedDepthStack.length = depth;
          const fedAncestors = fedDepthStack[depth - 1] ?? 0;
          depthById[id] = fedAncestors;
          fedDepthStack[depth] = fedAncestors + (fedIds.has(id) ? 1 : 0);
        });
      });
    fed.sort((a, b) => (orderById[a.id] ?? 0) - (orderById[b.id] ?? 0));

    return fed.map((businessObject) => {
      const stats = createEmptyQties();
      accumulateAnnotationQties(
        stats,
        annotationWithQties,
        getQtyFormulasByTemplateId(businessObject)
      );
      return {
        id: businessObject.id,
        number: numberById[businessObject.id] ?? null,
        label: businessObject.label ?? "",
        depth: depthById[businessObject.id] ?? 0,
        qtyLabel: getBusinessObjectQtyLabel(businessObject.unit, stats),
      };
    });
  }, [annotation, qties, scopeObjects, rels, listingsById]);
}
