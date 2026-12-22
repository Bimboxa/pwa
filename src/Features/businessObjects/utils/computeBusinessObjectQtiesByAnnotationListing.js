import computeBusinessObjectQties from "./computeBusinessObjectQties.js";
import { getAnnotationListingKey } from "./annotationListingKeys.js";

// « Ventiler par liste d'annotations » (listing.splitByAnnotationListing):
// the quantities of the business objects, computed once per ANNOTATION
// listing feeding them — same rule as computeBusinessObjectQties, run on the
// annotations of one annotation listing at a time, so every bucket also
// carries its own « Décomposer par groupe » breakdown.
//
// Same arguments as computeBusinessObjectQties. A part link follows its
// host annotation (a part whose host is out of the bucket is out of play);
// a painted part goes to the listing of its host annotation too. A constant
// formula (hand-entered quantity of a template) counts once in EACH bucket
// holding annotations of that template.
//
// => {[annotationListingKey]: computeBusinessObjectQties() result} — the
// buckets feeding at least one object only; key = getAnnotationListingKey.
export default function computeBusinessObjectQtiesByAnnotationListing({
  rels,
  annotations,
  businessObjects,
  partLinks,
  paintedParts,
  annotationGroups,
} = {}) {
  const annotationsByKey = new Map();
  const keyByAnnotationId = new Map();
  (annotations ?? []).forEach((annotation) => {
    const key = getAnnotationListingKey(annotation);
    keyByAnnotationId.set(annotation.id, key);
    if (!annotationsByKey.has(key)) annotationsByKey.set(key, []);
    annotationsByKey.get(key).push(annotation);
  });

  const paintedPartsByKey = new Map();
  (paintedParts ?? []).forEach((part) => {
    const key = keyByAnnotationId.get(part.hostAnnotationId);
    // host out of play: the part is out of play too
    if (key === undefined) return;
    if (!paintedPartsByKey.has(key)) paintedPartsByKey.set(key, []);
    paintedPartsByKey.get(key).push(part);
  });

  const byKey = {};
  annotationsByKey.forEach((listingAnnotations, key) => {
    const qties = computeBusinessObjectQties({
      rels,
      annotations: listingAnnotations,
      businessObjects,
      partLinks,
      paintedParts: paintedPartsByKey.get(key) ?? [],
      annotationGroups,
    });
    if (Object.keys(qties.qtiesByObjectId).length > 0) byKey[key] = qties;
  });
  return byKey;
}
