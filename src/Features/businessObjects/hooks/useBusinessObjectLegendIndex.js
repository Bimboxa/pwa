import { useMemo } from "react";
import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import buildBusinessObjectLegendIndex from "../utils/buildBusinessObjectLegendIndex";
import {
  PART_LINK_MODE,
  getPartLinkMode,
} from "../utils/businessObjectPartLinks";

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
    const [businessObjects, rels, partRows] = await Promise.all([
      db.businessObjects.where("listingId").equals(listingId).toArray(),
      db.relsBusinessObjectAnnotation
        .where("listingId")
        .equals(listingId)
        .toArray(),
      // "Lien par partie" rows of the listing's objects
      db.meshPaints
        ? db.meshPaints.where("listingId").equals(listingId).toArray()
        : [],
    ]);
    return {
      businessObjects: businessObjects.filter((o) => !o.deletedAt),
      rels: rels.filter((r) => !r.deletedAt),
      partHostIds: partRows
        .filter((row) => !row.deletedAt && row.businessObjectId)
        .map((row) => row.hostAnnotationId),
      // included parts: [host annotation id, object id]
      partLinks: partRows
        .filter(
          (row) =>
            !row.deletedAt &&
            row.businessObjectId &&
            getPartLinkMode(row) === PART_LINK_MODE.INCLUDE
        )
        .map((row) => [row.hostAnnotationId, row.businessObjectId]),
    };
  }, [listingId, relsUpdatedAt, businessObjectsUpdatedAt]);

  return useMemo(() => {
    if (!data) return null;
    const index = buildBusinessObjectLegendIndex(data);
    // annotations hosting linked parts ("Lien par partie"): kept on screen
    // by the 2D legend pass (applyBusinessObjectLegend, keepPartHosts)
    index.partHostIdSet = new Set(data.partHostIds);
    // objects fed through a part of an annotation (legend rows,
    // buildBusinessObjectLegendItems)
    index.partObjectIdsByHostId = new Map();
    data.partLinks.forEach(([hostId, objectId]) => {
      if (!index.partObjectIdsByHostId.has(hostId))
        index.partObjectIdsByHostId.set(hostId, new Set());
      index.partObjectIdsByHostId.get(hostId).add(objectId);
    });
    return index;
  }, [data]);
}
