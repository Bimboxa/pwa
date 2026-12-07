import { useMemo } from "react";

import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import { getValueMapsOfListings } from "../services/valueMapsDb";
import { isValueMapListing } from "../utils/sanitizeValueMapDefinition";

const EMPTY = [];

// The value-map listings of the selected scope, each with its maps:
// [{ listing, maps }], in the listings' rank order. Empty when the scope has
// none (the usual case: nothing else runs then).
export default function useValueMapListings() {
  // data

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);

  const listings = useLiveQuery(async () => {
    if (!projectId || !scopeId) return EMPTY;
    const rows = await db.listings
      .where("projectId")
      .equals(projectId)
      .toArray();
    const own = rows
      .filter(
        (l) => !l.deletedAt && l.scopeId === scopeId && isValueMapListing(l)
      )
      .sort((a, b) => String(a.rank ?? "").localeCompare(String(b.rank ?? "")));
    return own.length ? own : EMPTY;
  }, [projectId, scopeId]);

  const listingIdsKey = (listings ?? EMPTY).map((l) => l.id).join("|");
  const maps = useLiveQuery(
    () =>
      listingIdsKey ? getValueMapsOfListings(listingIdsKey.split("|")) : EMPTY,
    [listingIdsKey]
  );

  // main

  return useMemo(() => {
    if (!listings?.length) return EMPTY;
    return listings.map((listing) => ({
      listing,
      maps: (maps ?? EMPTY).filter((map) => map.listingId === listing.id),
    }));
  }, [listings, maps]);
}
