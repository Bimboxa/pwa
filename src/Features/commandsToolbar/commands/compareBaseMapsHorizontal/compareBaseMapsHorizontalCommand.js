import IconCompareBaseMapsHorizontal from "Features/icons/IconCompareBaseMapsHorizontal";
import { COMPARE_AXIS_HORIZONTAL } from "Features/baseMapsCompare/constants/baseMapsCompareConstants";

import createCompareBaseMapsCommand from "../../utils/createCompareBaseMapsCommand";

// Horizontal slider line, dragged up / down: the main base map above it,
// the other displayed base maps below.
export default createCompareBaseMapsCommand({
  key: "COMPARE_BASE_MAPS_HORIZONTAL",
  label: "Comparer les fonds de plan (curseur horizontal)",
  Icon: IconCompareBaseMapsHorizontal,
  axis: COMPARE_AXIS_HORIZONTAL,
});
