import { getLinkedTemplateIds } from "./linkedTemplateIds.js";
import { isAnnotationExcluded } from "./excludedAnnotationIds.js";

// "Lien par partie" (brush tool of the link tools): ONE face or ONE edge of
// an annotation's 3D object feeds — or is taken out of — a business object.
//
// Storage: a db.meshPaints row (Features/meshPaint) WITHOUT a painting
// template, carrying the object instead:
//   {..., annotationTemplateId: null, listingId (of the OBJECT),
//    businessObjectId, linkMode: "INCLUDE" | "EXCLUDE",
//    hostAnnotationId, baseMapId, partType: "FACE" | "EDGE", geometry, sync}
// A 3D face / edge has no persistent id (every rebuild renumbers them): the
// row is a geometric snapshot re-synced on its host like a painted part, so
// it rides the whole meshPaints machinery (re-sync, base-map re-framing,
// transforms, splits, undo, Krto export). The template brush never sees these
// rows: resolveMeshPaints drops template-less rows, and the paint toggle
// leaves them out of its matches (getScopePaintRowsOfBaseMap).
//
// Precedence — the most precise link wins:
// - INCLUDE: the part feeds the object while its host annotation does NOT
//   already feed it as a whole (by annotation or by template) — otherwise
//   the part is already counted, the row is ignored;
// - EXCLUDE: the part is subtracted from the object while its host DOES feed
//   it as a whole — otherwise there is nothing to subtract from.
// A FACE counts for its surface, an EDGE for its length, never for a count.
export const PART_LINK_MODE = { INCLUDE: "INCLUDE", EXCLUDE: "EXCLUDE" };

export function isBusinessObjectPartLink(row) {
  return Boolean(row?.businessObjectId);
}

export function getPartLinkMode(row) {
  return row?.linkMode === PART_LINK_MODE.EXCLUDE
    ? PART_LINK_MODE.EXCLUDE
    : PART_LINK_MODE.INCLUDE;
}

// Does `annotation` feed `businessObject` as a WHOLE: by annotation (a live
// rel of the pair — relAnnotationIdSet: the annotation ids rel-linked to the
// object) or by template (linked template, annotation not excluded)?
export function isAnnotationFeedingBusinessObject({
  annotation,
  businessObject,
  relAnnotationIdSet,
}) {
  if (!annotation || !businessObject) return false;
  if (relAnnotationIdSet?.has(annotation.id)) return true;
  if (annotation.isMeshCell || !annotation.annotationTemplateId) return false;
  if (
    !getLinkedTemplateIds(businessObject).includes(
      annotation.annotationTemplateId
    )
  )
    return false;
  return !isAnnotationExcluded(businessObject, annotation.id);
}

// What a brush click does on a part.
// matches: the object's own part links already at that place (any mode);
// mode: the armed flavour; hostFeedsObject: isAnnotationFeedingBusinessObject
// of the part's host.
// => {action: "ADDED" | "REMOVED" | "REPLACED" | null, deleteIds, add,
//     reason?: "ALREADY_LINKED" | "NOT_LINKED"}
// - a link of the armed mode already there → REMOVED (re-click toggles);
// - a link of the other mode there → REPLACED;
// - nothing there → ADDED, unless the rule above makes it pointless:
//   INCLUDE on a host already feeding the object (ALREADY_LINKED), EXCLUDE
//   on a host that does not (NOT_LINKED).
export function planBusinessObjectPartToggle({
  matches,
  mode,
  hostFeedsObject,
  ensure = false,
}) {
  const list = matches ?? [];
  const deleteIds = list.map((row) => row.id);
  if (list.some((row) => getPartLinkMode(row) === mode)) {
    // ensure ("Sélection" tool): the part is SET to the flavour — a part
    // already there is left as it is, never toggled off
    if (ensure)
      return { action: null, deleteIds: [], add: false, reason: "ALREADY_SET" };
    return { action: "REMOVED", deleteIds, add: false };
  }
  const refusal =
    mode === PART_LINK_MODE.EXCLUDE
      ? hostFeedsObject
        ? null
        : "NOT_LINKED"
      : hostFeedsObject
        ? "ALREADY_LINKED"
        : null;
  if (refusal)
    return { action: null, deleteIds: [], add: false, reason: refusal };
  return {
    action: list.length > 0 ? "REPLACED" : "ADDED",
    deleteIds,
    add: true,
  };
}

// What ONE brush click does on SEVERAL parts of a host (edge scope of the
// link brush: the continuous edges, or every edge of the annotation).
// items: [{candidate, matches, ...}] — the clicked part FIRST, then the other
// parts of the scope; matches: the object's own links at each place.
// The clicked part decides (planBusinessObjectPartToggle):
// - REMOVED: the links of the armed mode go on every part of the scope;
// - ADDED / REPLACED: every part of the scope is SET to the armed mode — a
//   part already there is left alone, a link of the other mode is replaced.
// => {action, reason?, add: items to write, deleteIds}
export function planBusinessObjectPartScope({ items, mode, hostFeedsObject }) {
  const none = { action: null, add: [], deleteIds: [] };
  const list = (items ?? []).filter((item) => item?.candidate);
  if (list.length === 0) return none;
  const clicked = planBusinessObjectPartToggle({
    matches: list[0].matches,
    mode,
    hostFeedsObject,
  });
  if (!clicked.action) return { ...none, reason: clicked.reason };

  const deleteIds = new Set();
  if (clicked.action === "REMOVED") {
    list.forEach((item) =>
      (item.matches ?? []).forEach((row) => {
        if (getPartLinkMode(row) === mode) deleteIds.add(row.id);
      })
    );
    return { action: "REMOVED", add: [], deleteIds: [...deleteIds] };
  }
  const add = [];
  list.forEach((item) => {
    const plan = planBusinessObjectPartToggle({
      matches: item.matches,
      mode,
      hostFeedsObject,
      ensure: true,
    });
    if (!plan.action) return;
    plan.deleteIds.forEach((id) => deleteIds.add(id));
    add.push(item);
  });
  return { action: clicked.action, add, deleteIds: [...deleteIds] };
}

// Signed quantities of the part links of ONE object, per precedence rule.
// parts: [{annotationId (host), mode, partType, surface, length, counted}]
// (measured upstream, `counted: false` for an orphan / unmeasured part);
// wholeAnnotationIdSet: the annotations feeding the object as a whole.
// => [{part, sign: 1 | -1}] — the parts that actually count.
export function getEffectivePartLinks(parts, wholeAnnotationIdSet) {
  const effective = [];
  (parts ?? []).forEach((part) => {
    if (!part?.counted) return;
    const hostIsWhole = Boolean(wholeAnnotationIdSet?.has(part.annotationId));
    if (part.mode === PART_LINK_MODE.EXCLUDE) {
      if (hostIsWhole) effective.push({ part, sign: -1 });
    } else if (!hostIsWhole) {
      effective.push({ part, sign: 1 });
    }
  });
  return effective;
}
