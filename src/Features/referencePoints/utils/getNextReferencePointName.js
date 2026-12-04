import getNextAutoNumberLabel from "../../annotations/utils/getNextAutoNumberLabel.js";

import { REFERENCE_POINT_NAME_PREFIX } from "../constants/referencePoints.js";

// Name of the next reference point of a scope: "R<max + 1>" over the names
// that are exactly the prefix followed by digits (renamed points — "Angle
// NO" — are ignored, a deleted number is not reused below the max).
export default function getNextReferencePointName(existingNames) {
  return getNextAutoNumberLabel(
    { autoNumberPrefix: REFERENCE_POINT_NAME_PREFIX },
    existingNames
  );
}
