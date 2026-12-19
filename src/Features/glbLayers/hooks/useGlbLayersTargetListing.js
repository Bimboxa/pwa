import { useSelector } from "react-redux";

import { nanoid } from "@reduxjs/toolkit";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useObjectsTargetListings from "Features/objectsLibrary/hooks/useObjectsTargetListings";

import getDefaultLocatedEntityModel from "Features/listings/utils/getDefaultLocatedEntityModel";

// Name of the listing created along when the scope has no annotations list.
const DEFAULT_LISTING_NAME = "Repérage";

// Listing that receives the templates of a layered GLB import: the selected
// annotations list, else the first one of the scope — none = a new
// « Repérage » list, created along with the templates.
//
// Returns { listing, listingName, getNewListing } — getNewListing(): the row
// to create (null when `listing` exists), a new id at every call.
export default function useGlbLayersTargetListing() {
  // data

  const appConfig = useAppConfig();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const selectedListingId = useSelector((s) => s.listings.selectedListingId);
  const listings = useObjectsTargetListings();

  // helpers

  const listing =
    listings.find((l) => l.id === selectedListingId) ?? listings[0] ?? null;

  function getNewListing() {
    if (listing) return null;
    const entityModel = getDefaultLocatedEntityModel(appConfig);
    return {
      id: nanoid(),
      name: DEFAULT_LISTING_NAME,
      projectId,
      scopeId,
      canCreateItem: true,
      table: entityModel?.defaultTable ?? "entities",
      ...(entityModel && {
        entityModel,
        entityModelKey: entityModel.key,
      }),
    };
  }

  return {
    listing,
    listingName: listing?.name ?? DEFAULT_LISTING_NAME,
    getNewListing,
  };
}
