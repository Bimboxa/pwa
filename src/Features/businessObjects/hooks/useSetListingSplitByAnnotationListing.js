import { useDispatch } from "react-redux";

import { triggerListingsUpdate } from "Features/listings/listingsSlice";

import useCanEditRecord from "App/hooks/useCanEditRecord";
import db from "App/db/db";

// « Ventiler par liste d'annotations » of a business-object listing
// (listing.splitByAnnotationListing): the tree starts with one row per
// annotation listing feeding its objects, then repeats the objects under
// each of them with their quantities in that annotation listing
// (BusinessObjectsTree). Set from the "..." menu of the listing and from its
// properties panel.
export default function useSetListingSplitByAnnotationListing() {
  const dispatch = useDispatch();
  const { guardEditRecord } = useCanEditRecord();

  return async (listing, splitByAnnotationListing) => {
    if (!listing?.id || !guardEditRecord(listing)) return;
    await db.listings.update(listing.id, {
      splitByAnnotationListing: Boolean(splitByAnnotationListing),
    });
    dispatch(triggerListingsUpdate());
  };
}
