import { useMemo } from "react";
import { useSelector } from "react-redux";

import useBusinessObjects from "./useBusinessObjects";
import useBusinessObjectQties from "./useBusinessObjectQties";

import getBusinessObjectQtyLabel, {
  getBusinessObjectUnitLabel,
} from "../utils/getBusinessObjectQtyLabel";
import getBusinessObjectQtyValue from "../utils/getBusinessObjectQtyValue";

// Quantities column of the legend block while a business objects listing is
// the legend of the editors (viewers.legendListingId): the quantities of the
// objects' tree beside the editor (displayed base maps), in the shape
// NodeLegendStatic reads — {[businessObjectId]: {mainQtyLabel, mainQtyUnit,
// mainQtyValue}}. null when no listing is the legend.
export default function useBusinessObjectLegendQtiesById() {
  // data

  const listingId = useSelector((s) => s.viewers.legendListingId);
  const { value: businessObjects } = useBusinessObjects({ listingId });
  const { qtiesByObjectId } = useBusinessObjectQties({
    listingId,
    filterByDisplayedBaseMaps: true,
    enabled: Boolean(listingId),
  });

  // main

  return useMemo(() => {
    if (!listingId) return null;
    const qtiesById = {};
    (businessObjects ?? []).forEach((businessObject) => {
      const qties = qtiesByObjectId?.[businessObject.id];
      if (!qties || !businessObject.unit) return;
      const label = getBusinessObjectQtyLabel(businessObject.unit, qties);
      if (!label) return;
      qtiesById[businessObject.id] = {
        mainQtyLabel: label,
        mainQtyUnit: getBusinessObjectUnitLabel(businessObject.unit),
        mainQtyValue: getBusinessObjectQtyValue(businessObject.unit, qties),
      };
    });
    return qtiesById;
  }, [listingId, businessObjects, qtiesByObjectId]);
}
