import { useMemo } from "react";
import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import buildBusinessObjectLegendIndex from "../utils/buildBusinessObjectLegendIndex";

// Legend index of the listing picked as the legend of the editors
// (viewers.legendListingId, bottom bar SelectorLegendMode) — see
// buildBusinessObjectLegendIndex. null when no legend is active (the
// annotations keep their own colors) or while the listing loads.
//
// `enabled: false` skips the queries (consumers that never restyle).
export default function useBusinessObjectLegendIndex({ enabled = true } = {}) {
  // data

  const legendListingId = useSelector((s) => s.viewers.legendListingId);
  const relsUpdatedAt = useSelector((s) => s.businessObjects?.relsUpdatedAt);
  const businessObjectsUpdatedAt = useSelector(
    (s) => s.businessObjects?.businessObjectsUpdatedAt
  );

  const listingId = enabled ? legendListingId : null;

  // main

  const data = useLiveQuery(async () => {
    if (!listingId) return null;
    const [businessObjects, rels] = await Promise.all([
      db.businessObjects.where("listingId").equals(listingId).toArray(),
      db.relsBusinessObjectAnnotation
        .where("listingId")
        .equals(listingId)
        .toArray(),
    ]);
    return {
      businessObjects: businessObjects.filter((o) => !o.deletedAt),
      rels: rels.filter((r) => !r.deletedAt),
    };
  }, [listingId, relsUpdatedAt, businessObjectsUpdatedAt]);

  return useMemo(
    () => (data ? buildBusinessObjectLegendIndex(data) : null),
    [data]
  );
}
