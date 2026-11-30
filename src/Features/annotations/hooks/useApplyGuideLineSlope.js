import db from "App/db/db";

import useSelectedAnnotation from "Features/annotations/hooks/useSelectedAnnotation";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

import commitPointsOffsetsService from "Features/threedVertexOffset/services/commitPointsOffsetsService";
import { getGuideLineLength } from "Features/annotations/utils/resolveIsoDrivenGuideLines";

// Sets the slope (%) of one guideLine in the selected annotation's ordered
// `guideLines` sequence. offsetTop is NOT written here — it is derived at
// resolve time (useAnnotationsV2) from the guideLines + slopes, so the 3D mesh
// and quantities update automatically and stay consistent with the contour.
//
// Iso-driven line (hanging on two isoHeight edges, see
// resolveIsoDrivenGuideLines): its slope is derived from the iso heights, so
// the new slope is written as the HEIGHT of the end iso edge (both its
// points). A free line following its neighbour's slope is read-only.
export default function useApplyGuideLineSlope() {
  const annotation = useSelectedAnnotation();
  const baseMap = useMainBaseMap();

  return async (index, slopePct) => {
    if (!annotation?.id || !Number.isInteger(index) || index < 0) return;

    const resolved = annotation.guideLines?.[index];
    if (resolved?.isSlopeInherited) return;
    const endIds = resolved?.isoEnd?.pointIds;
    const meterByPx = baseMap?.meterByPx;
    if (resolved?.isIsoDriven && endIds?.length === 2 && meterByPx > 0) {
      const lengthM = getGuideLineLength(resolved.points) * meterByPx;
      const height =
        resolved.startHeight + (lengthM * (Number(slopePct) || 0)) / 100;
      await commitPointsOffsetsService({
        annotationId: annotation.id,
        offsetsByPointId: {
          [endIds[0]]: { offsetTop: height },
          [endIds[1]]: { offsetTop: height },
        },
      });
      return;
    }

    const raw = await db.annotations.get(annotation.id);
    if (!raw || !Array.isArray(raw.guideLines) || !raw.guideLines[index])
      return;

    const guideLines = raw.guideLines.map((g, i) =>
      i === index ? { ...g, slopePct: Number(slopePct) || 0 } : g
    );
    await db.annotations.update(annotation.id, { guideLines });
  };
}
