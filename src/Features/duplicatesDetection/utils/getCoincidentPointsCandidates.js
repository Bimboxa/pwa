import getCoincidentConsecutivePointIndices, {
  COINCIDENT_POINTS_EPS,
} from "Features/annotations/utils/getCoincidentConsecutivePointIndices";
import { getAnnotationRingClosed } from "Features/annotations/utils/segmentFlags";

import { isExcludedFromDetection } from "./getDuplicateCandidates";
import { DUPLICATE_TYPES } from "../constants/duplicatesDetectionConstants";

// Without the image size, exact duplicates only (pixel space).
const EPS_PX_FALLBACK = 1e-3;

// Lines / strips / polygons holding consecutive coincident points on their
// contour or a cut (« points en doublon »), out of a resolved useAnnotationsV2
// set (pixel-space points). Like getCutOverlapCandidates, a template is not
// required — the check stays inside one annotation. `imageSize` (base map
// image) scales the tolerance to the one of the write-time check.
// → [{ annotationId, pointsCount }]
export default function getCoincidentPointsCandidates(
  annotations,
  { baseMapId = null, imageSize = null } = {}
) {
  const epsX =
    imageSize?.width > 0
      ? COINCIDENT_POINTS_EPS * imageSize.width
      : EPS_PX_FALLBACK;
  const epsY =
    imageSize?.height > 0
      ? COINCIDENT_POINTS_EPS * imageSize.height
      : EPS_PX_FALLBACK;

  const out = [];
  for (const a of annotations ?? []) {
    if (!a || !DUPLICATE_TYPES.includes(a.type)) continue;
    if (!Array.isArray(a.points) || a.points.length < 2) continue;
    if (isExcludedFromDetection(a, { baseMapId })) continue;
    let pointsCount = getCoincidentConsecutivePointIndices(a.points, {
      closed: getAnnotationRingClosed(a),
      epsX,
      epsY,
    }).length;
    for (const cut of a.cuts ?? []) {
      pointsCount += getCoincidentConsecutivePointIndices(cut?.points, {
        closed: true,
        epsX,
        epsY,
      }).length;
    }
    if (pointsCount > 0) out.push({ annotationId: a.id, pointsCount });
  }
  return out;
}
