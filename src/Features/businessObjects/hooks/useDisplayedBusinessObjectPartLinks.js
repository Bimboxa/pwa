import { useMemo } from "react";
import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import useBusinessObjectPartLinks from "./useBusinessObjectPartLinks";

import { PART_LINK_MODE } from "../utils/businessObjectPartLinks";

const EMPTY = [];

// Colour of an excluded part (and of a part that is no longer found): the
// light grey of the annotations feeding no object of the legend.
export const PART_LINK_EXCLUDED_COLOR = "#9e9e9e";
const DEFAULT_COLOR = "#7b1fa2";

// "Lien par partie" rows the editors draw over the annotations, with their
// look:
// - the parts of the objects of the listing picked as the legend
//   (viewers.legendListingId);
// - the parts of the object armed in the picking mode, whatever the legend —
//   what the link brush toggles.
// => [{...part (useBusinessObjectPartLinks), color, isExcluded}]
// An included part takes the colour of its object, an excluded one is grey.
// `enabled: false` skips the queries.
export default function useDisplayedBusinessObjectPartLinks({
  enabled = true,
} = {}) {
  // data

  const legendListingId = useSelector((s) => s.viewers.legendListingId);
  const linkingBusinessObjectId = useSelector(
    (s) => s.businessObjects.linkingBusinessObjectId
  );
  const businessObjectsUpdatedAt = useSelector(
    (s) => s.businessObjects.businessObjectsUpdatedAt
  );
  const isOn = enabled && Boolean(legendListingId || linkingBusinessObjectId);

  const parts = useBusinessObjectPartLinks({ enabled: isOn });

  const shown = useMemo(
    () =>
      isOn
        ? parts.filter(
            (part) =>
              part.businessObjectId === linkingBusinessObjectId ||
              (legendListingId && part.listingId === legendListingId)
          )
        : EMPTY,
    [isOn, parts, legendListingId, linkingBusinessObjectId]
  );

  const objectIdsKey = [...new Set(shown.map((part) => part.businessObjectId))]
    .sort()
    .join(",");
  const colorByObjectId = useLiveQuery(async () => {
    if (!objectIdsKey) return {};
    const objects = await db.businessObjects.bulkGet(objectIdsKey.split(","));
    const byId = {};
    objects.forEach((object) => {
      if (object && !object.deletedAt) byId[object.id] = object.color ?? null;
    });
    return byId;
  }, [objectIdsKey, businessObjectsUpdatedAt]);

  // main

  return useMemo(() => {
    if (shown.length === 0 || !colorByObjectId) return EMPTY;
    return shown
      .filter((part) => part.businessObjectId in colorByObjectId)
      .map((part) => {
        const isExcluded = part.mode === PART_LINK_MODE.EXCLUDE;
        return {
          ...part,
          isExcluded,
          color:
            isExcluded || part.isOrphan
              ? PART_LINK_EXCLUDED_COLOR
              : colorByObjectId[part.businessObjectId] || DEFAULT_COLOR,
        };
      });
  }, [shown, colorByObjectId]);
}
