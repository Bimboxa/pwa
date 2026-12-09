import { nanoid } from "@reduxjs/toolkit";

import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";
import { getTemplatelessDraftKey } from "Features/annotations/utils/templatelessAnnotations";

// Writes the two-point POLYLINEs of a rectangle drawn on an elevation
// (getPlanPolylinesFromElevationRect — one per offset segment it spans) on
// the host base map: templateless annotations of the scope (no template, no
// listing — same rows as the « Dessin » tool, with its remembered style),
// carrying `offsetZ` and `height`. ONE batch: the points (db.points,
// normalized on the host image) and every annotation land in the transaction
// of the first one (`siblingRows` of useCreateAnnotation).
//
// @returns {Promise<Object[]>} the annotation rows, empty when nothing was
//   written
export default async function createPlanPolylinesFromElevationRectService({
  polylines,
  hostBaseMap,
  projectId,
  scopeId,
  draftProps,
  createAnnotation,
}) {
  const imageSize = hostBaseMap?.getImageSize?.();
  if (
    !polylines?.length ||
    !imageSize?.width ||
    !imageSize?.height ||
    !scopeId
  ) {
    return [];
  }

  const pointRows = [];
  const rows = polylines.map((polyline) => {
    const points = polyline.points.map((point) => {
      const row = {
        id: nanoid(),
        x: point.x / imageSize.width,
        y: point.y / imageSize.height,
        baseMapId: hostBaseMap.id,
        projectId,
      };
      pointRows.push(row);
      return { id: row.id };
    });
    return {
      id: nanoid(),
      points,
      offsetZ: polyline.offsetZ,
      height: polyline.height,
    };
  });

  const [first, ...siblings] = rows;
  const annotation = {
    ...getTemplatelessDraft("POLYLINE", draftProps),
    ...first,
    type: "POLYLINE",
    isTemplateless: true,
    projectId,
    scopeId,
    listingId: null,
    baseMapId: hostBaseMap.id,
  };

  const created = await createAnnotation(annotation, {
    pointRowsToSave: pointRows,
    siblingRows: siblings,
  });
  if (!created) return [];
  return rows.map((row) => ({ ...annotation, ...row }));
}

export const PLAN_POLYLINE_DRAFT_KEY = getTemplatelessDraftKey("POLYLINE");
