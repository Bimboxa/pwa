import IconCompareBaseMapsVertical from "Features/icons/IconCompareBaseMapsVertical";
import { COMPARE_AXIS_VERTICAL } from "Features/baseMapsCompare/constants/baseMapsCompareConstants";

import createCompareBaseMapsCommand from "../../utils/createCompareBaseMapsCommand";

// Vertical slider line, dragged left / right: the main base map on its
// left, the other displayed base maps on its right.
export default createCompareBaseMapsCommand({
  key: "COMPARE_BASE_MAPS_VERTICAL",
  label: "Comparer les fonds de plan (curseur vertical)",
  Icon: IconCompareBaseMapsVertical,
  axis: COMPARE_AXIS_VERTICAL,
});
