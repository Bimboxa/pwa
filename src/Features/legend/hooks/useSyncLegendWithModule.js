import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setLegendListingId } from "Features/viewers/viewersSlice";

import {
  getBusinessObjectTypeKeyFromModuleKey,
  isBusinessObjectsModuleKey,
} from "Features/businessObjects/utils/businessObjectModuleKeys";
import getBusinessObjectTypeOfListing from "Features/businessObjects/utils/getBusinessObjectTypeOfListing";

// Default legend of the editors (viewers.legendListingId) per module:
// - a business objects module (Quantités, Ouvrages…) shows the legend of its
//   selected listing (left panel) — when the listing type carries a legend
//   style (feature legendStyle);
// - back in the Dessin module from such a module: the annotations' own
//   colors (« Matériaux »).
// Only a CHANGE of module / listing sets the default: the bottom bar selector
// (SelectorLegendMode) keeps the last word until the next change.
// Mounted once (LayoutDesktop).
export default function useSyncLegendWithModule() {
  const dispatch = useDispatch();

  // data

  const moduleKey = useSelector((s) => s.viewers.selectedViewerKey);
  // the module's selected listing, when it can be a legend
  const listingId = useSelector((s) => {
    const typeKey = getBusinessObjectTypeKeyFromModuleKey(
      s.viewers.selectedViewerKey
    );
    if (!typeKey) return null;
    const id = s.businessObjects.selectedListingId;
    const listing = id ? s.listings.listingsById?.[id] : null;
    if (!listing) return null;
    const type = getBusinessObjectTypeOfListing(listing);
    return type?.key === typeKey && type.features?.legendStyle ? id : null;
  });

  // state

  const previousRef = useRef({ moduleKey, listingId });

  // effects

  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = { moduleKey, listingId };
    if (previous.moduleKey === moduleKey && previous.listingId === listingId)
      return;
    if (isBusinessObjectsModuleKey(moduleKey)) {
      if (listingId) dispatch(setLegendListingId(listingId));
    } else if (
      moduleKey === "MAP" &&
      isBusinessObjectsModuleKey(previous.moduleKey)
    ) {
      dispatch(setLegendListingId(null));
    }
  }, [moduleKey, listingId, dispatch]);
}
