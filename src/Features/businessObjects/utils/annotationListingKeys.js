// « Ventiler par liste d'annotations » (listing.splitByAnnotationListing):
// bucket keys of the breakdown of a business-object listing per ANNOTATION
// listing (annotation.listingId).

// Key of the "no listing" bucket (an annotation without listingId).
export const NO_ANNOTATION_LISTING_KEY = "";

export const NO_ANNOTATION_LISTING_LABEL = "Sans liste";

// Bucket key of an annotation: the id of its annotation listing.
export function getAnnotationListingKey(annotation) {
  return annotation?.listingId ?? NO_ANNOTATION_LISTING_KEY;
}
