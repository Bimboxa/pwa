import { useMemo } from "react";

import createAnnotationLabeler from "../utils/createAnnotationLabeler";
import getCoincidentPointsCandidates from "../utils/getCoincidentPointsCandidates";

const EMPTY = { rows: [] };

// Lines / strips / polygons of the helper's live annotations holding
// consecutive coincident points, as display rows shaped for
// RowDuplicateAnnotation (`detailText`: number of points in excess). Computed
// live (not from the run result), so a fixed annotation leaves the list as
// soon as the query catches up.
export default function useCoincidentPointsHelperRows({
  annotations,
  templateById,
  baseMap,
}) {
  return useMemo(() => {
    const candidates = getCoincidentPointsCandidates(annotations, {
      baseMapId: baseMap?.id,
      imageSize: baseMap?.getImageSize?.(),
    });
    if (!candidates.length) return EMPTY;

    const { byId, getLabel } = createAnnotationLabeler(
      annotations,
      templateById
    );
    const rows = candidates.map(({ annotationId, pointsCount }) => {
      const annotation = byId.get(annotationId);
      return {
        annotationId,
        annotation,
        template: templateById?.[annotation.annotationTemplateId],
        label: getLabel(annotation),
        detailText: `${pointsCount} point${pointsCount > 1 ? "s" : ""} en doublon`,
        warning: true,
      };
    });
    return { rows };
  }, [annotations, templateById, baseMap]);
}
