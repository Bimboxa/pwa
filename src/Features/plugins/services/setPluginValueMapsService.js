import db from "App/db/db";

import { setListingValueMaps } from "Features/valueMaps/services/valueMapsDb";
import { isValueMapListing } from "Features/valueMaps/utils/sanitizeValueMapDefinition";
import sanitizeValueMaps from "Features/valueMaps/utils/sanitizeValueMaps";

import getPluginListingKey from "../utils/getPluginListingKey";

// The scope's value-map listing a plugin declared under `listingKey`.
export async function getPluginValueMapListing({
  projectId,
  scopeId,
  pluginKey,
  listingKey,
}) {
  if (!projectId || !scopeId || !pluginKey || typeof listingKey !== "string")
    return null;
  const listings = await db.listings
    .where("projectId")
    .equals(projectId)
    .toArray();
  return (
    listings.find(
      (l) =>
        !l.deletedAt &&
        l.scopeId === scopeId &&
        l.pluginKey === pluginKey &&
        isValueMapListing(l) &&
        getPluginListingKey(l) === listingKey
    ) ?? null
  );
}

// "valueMaps.set": the maps a plugin computed for one of its value-map
// listings ({ listing, maps }). Each call carries the WHOLE set of the
// listing — one map per base map — and replaces the previous one (an empty
// list clears the listing).
//
// Coordinates come in METERS in the base map frame, like every geometry of
// the plugin contract; a map on an unknown base map, or one without scale,
// is skipped. Only the fields / variants of the listing's declaration are
// kept (Features/valueMaps/utils/sanitizeValueMaps).
//
// `baseMaps`: the scope's resolved base maps (useBaseMaps).
export default async function setPluginValueMapsService({
  projectId,
  scopeId,
  pluginKey,
  baseMaps,
  params,
}) {
  const listing = await getPluginValueMapListing({
    projectId,
    scopeId,
    pluginKey,
    listingKey: params?.listing,
  });
  if (!listing) throw new Error("Unknown value map listing");

  const sanitized = sanitizeValueMaps(params?.maps, listing.valueMap);
  const scaled = new Set(
    (baseMaps ?? []).filter((b) => b.meterByPx > 0).map((b) => b.id)
  );
  const maps = sanitized.maps.filter((map) => scaled.has(map.baseMapId));

  const { stored, removed } = await setListingValueMaps({
    projectId,
    scopeId,
    listingId: listing.id,
    maps,
  });

  return {
    listingId: listing.id,
    stored,
    removed,
    skipped: sanitized.skipped + (sanitized.maps.length - maps.length),
  };
}
