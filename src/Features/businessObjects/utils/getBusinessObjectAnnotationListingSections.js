import compareSortIndex from "./compareSortIndex.js";
import {
  NO_ANNOTATION_LISTING_KEY,
  NO_ANNOTATION_LISTING_LABEL,
} from "./annotationListingKeys.js";

// Sections of the « Ventiler par liste d'annotations » breakdown of a
// business-object listing: one per annotation listing feeding its objects,
// in the annotation listings' order (rank, then name), the annotations
// without listing last.
//
// qtiesByAnnotationListingKey: computeBusinessObjectQtiesByAnnotationListing();
// listingsById: the listings (names and ranks of the annotation listings) —
// an unknown listing id keeps its section, named like the "no listing" one.
// => [{key, name, isNoListing, qtiesByObjectId, qtiesByGroupKeyByObjectId}]
// — [] when nothing to show.
export default function getBusinessObjectAnnotationListingSections({
  qtiesByAnnotationListingKey,
  listingsById,
} = {}) {
  return Object.entries(qtiesByAnnotationListingKey ?? {})
    .map(([key, qties]) => {
      const listing =
        key === NO_ANNOTATION_LISTING_KEY ? null : listingsById?.[key];
      return {
        key,
        name: listing?.name ?? listing?.label ?? NO_ANNOTATION_LISTING_LABEL,
        isNoListing: !listing,
        rank: listing?.rank ?? null,
        qtiesByObjectId: qties.qtiesByObjectId,
        qtiesByGroupKeyByObjectId: qties.qtiesByGroupKeyByObjectId,
      };
    })
    .sort(
      (a, b) =>
        Number(a.isNoListing) - Number(b.isNoListing) ||
        compareSortIndex(a.rank, b.rank) ||
        a.name.localeCompare(b.name)
    )
    .map(
      ({
        key,
        name,
        isNoListing,
        qtiesByObjectId,
        qtiesByGroupKeyByObjectId,
      }) => ({
        key,
        name,
        isNoListing,
        qtiesByObjectId,
        qtiesByGroupKeyByObjectId,
      })
    );
}
