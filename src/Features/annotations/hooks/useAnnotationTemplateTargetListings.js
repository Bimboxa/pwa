import { useMemo } from "react";
import { useSelector } from "react-redux";

import useListings from "Features/listings/hooks/useListings";
import useLinkedListings from "Features/listings/hooks/useLinkedListings";

// Listings of the selected scope a new annotation template can be added to:
// its annotation listings, without the system listings (drawn through a
// SYSTEM template) nor the ones linked from another scope (read-only).
export default function useAnnotationTemplateTargetListings() {
  // data

  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  const { value: listings } = useListings({
    filterByScopeId: selectedScopeId,
    filterByEntityModelType: "LOCATED_ENTITY",
    excludeSystemListings: true,
  });
  const { isLinkedListing } = useLinkedListings();

  // helpers

  return useMemo(
    () => (listings ?? []).filter((listing) => !isLinkedListing(listing.id)),
    [listings, isLinkedListing]
  );
}
