import sortAnnotationTemplatesByOrder from "./sortAnnotationTemplatesByOrder";

// Templates in the display order of the annotations panel
// (PopperMapListings): listing after listing in the listings order, each
// listing's templates in their own order (orderIndex, groups consolidated).
// Templates whose listing is not in `listings` are dropped.
export default function sortAnnotationTemplatesInPanelOrder(
  templates,
  listings
) {
  if (!templates || !listings) return templates;
  return listings.flatMap((listing) =>
    sortAnnotationTemplatesByOrder(
      templates.filter((t) => t.listingId === listing.id)
    )
  );
}
