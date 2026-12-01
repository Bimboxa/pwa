import { useMemo } from "react";

import useBusinessObjectListings from "Features/businessObjects/hooks/useBusinessObjectListings";
import useBusinessObjectCountsByListingId from "Features/businessObjects/hooks/useBusinessObjectCountsByListingId";

const EMPTY = [];

// Quantities lists (QUANTITY business-object listings) of the selected scope
// holding at least one object, sorted by rank: the lists of the "Quantités"
// side of the SCOPE popper. EMPTY while disabled or without such a list.
export default function useScopeQuantityListings({ enabled = true } = {}) {
  // data

  const listings = useBusinessObjectListings({ typeKey: "QUANTITY" });
  const countsByListingId = useBusinessObjectCountsByListingId();

  // result

  return useMemo(() => {
    if (!enabled || !listings?.length) return EMPTY;
    const filled = listings
      .filter((listing) => countsByListingId[listing.id] > 0)
      .map((listing) => ({
        listing,
        count: countsByListingId[listing.id],
      }));
    return filled.length > 0 ? filled : EMPTY;
  }, [enabled, listings, countsByListingId]);
}
