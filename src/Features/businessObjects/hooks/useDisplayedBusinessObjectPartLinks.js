import { useMemo } from "react";
import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import useBusinessObjectPartLinks from "./useBusinessObjectPartLinks";
import { useBusinessObjectSoloAnnotations } from "./useBusinessObjectSoloAnnotationIdSet";

import blendLegendLayers from "Features/legend/utils/blendLegendLayers";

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
// While an object is SOLO (businessObjects.soloBusinessObjectId), only its
// parts and its descendants' are drawn — the parts of the other objects
// leave the view like their annotations do (the armed object's stay).
// => [{...part (useBusinessObjectPartLinks), color, isExcluded, legend}]
// An included part takes the colour of its object, an excluded one is grey.
// legend: the object's legend style (blendLegendLayers of its colour +
// texture: {color, hasSolid, patterns, key}) for an included part that is
// found — null for an excluded / lost part, drawn plain grey.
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
  // the filter keys on the object the set is RESOLVED for (no blank frame
  // while it loads — useBusinessObjectSoloAnnotations)
  const requestedSoloBusinessObjectId = useSelector(
    (s) => s.businessObjects.soloBusinessObjectId ?? null
  );
  const {
    objectIdSet: soloObjectIdSet,
    resolvedBusinessObjectId: soloBusinessObjectId,
  } = useBusinessObjectSoloAnnotations(
    enabled ? requestedSoloBusinessObjectId : null
  );
  const isOn = enabled && Boolean(legendListingId || linkingBusinessObjectId);

  const parts = useBusinessObjectPartLinks({ enabled: isOn });

  const shown = useMemo(
    () =>
      isOn
        ? parts.filter(
            (part) =>
              part.businessObjectId === linkingBusinessObjectId ||
              (legendListingId &&
                part.listingId === legendListingId &&
                (!soloBusinessObjectId ||
                  soloObjectIdSet.has(part.businessObjectId)))
          )
        : EMPTY,
    [
      isOn,
      parts,
      legendListingId,
      linkingBusinessObjectId,
      soloBusinessObjectId,
      soloObjectIdSet,
    ]
  );

  const objectIdsKey = [...new Set(shown.map((part) => part.businessObjectId))]
    .sort()
    .join(",");
  const styleByObjectId = useLiveQuery(async () => {
    if (!objectIdsKey) return {};
    const objects = await db.businessObjects.bulkGet(objectIdsKey.split(","));
    const byId = {};
    objects.forEach((object) => {
      if (!object || object.deletedAt) return;
      const color = object.color || DEFAULT_COLOR;
      byId[object.id] = {
        color,
        legend: blendLegendLayers([{ color, fillType: object.fillType }]),
      };
    });
    return byId;
  }, [objectIdsKey, businessObjectsUpdatedAt]);

  // main

  return useMemo(() => {
    if (shown.length === 0 || !styleByObjectId) return EMPTY;
    return shown
      .filter((part) => part.businessObjectId in styleByObjectId)
      .map((part) => {
        const isExcluded = part.mode === PART_LINK_MODE.EXCLUDE;
        const isGrey = isExcluded || part.isOrphan;
        const style = styleByObjectId[part.businessObjectId];
        return {
          ...part,
          isExcluded,
          color: isGrey ? PART_LINK_EXCLUDED_COLOR : style.color,
          legend: isGrey ? null : style.legend,
        };
      });
  }, [shown, styleByObjectId]);
}
