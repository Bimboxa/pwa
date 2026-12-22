// SOLO of a whole business-object listing (header rows of « Ventiler par
// liste d'annotations »: every annotation of ONE annotation listing feeding
// the objects of the business-object listing). It rides the object solo
// (businessObjects.soloBusinessObjectId + soloAnnotationListingKey) with a
// pseudo object id standing for "every object of the listing", so every
// consumer of the object solo follows without knowing about it —
// useBusinessObjectSoloAnnotations resolves it.

const PREFIX = "businessObjectListing::";

export function getBusinessObjectListingSoloId(listingId) {
  return `${PREFIX}${listingId}`;
}

// => the listing id, or null when `soloId` is a plain object id
export function getSoloBusinessObjectListingId(soloId) {
  return typeof soloId === "string" && soloId.startsWith(PREFIX)
    ? soloId.slice(PREFIX.length)
    : null;
}
