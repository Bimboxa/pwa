import { nanoid } from "@reduxjs/toolkit";

import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";
import { getTemplatelessDraftKey } from "Features/annotations/utils/templatelessAnnotations";

// Writes the two-point POLYLINE of a rectangle drawn on an elevation
// (getPlanPolylineFromElevationRect) on the host base map: a templateless
// annotation of the scope (no template, no listing — same row as the
// « Dessin » tool, with its remembered style), carrying `offsetZ` and
// `height`. Points go to db.points, normalized on the host image, in the
// transaction of the annotation (`createAnnotation` of useCreateAnnotation).
//
// @returns {Promise<Object|null>} the annotation row
export default async function createPlanPolylineFromElevationRectService({
  polyline,
  hostBaseMap,
  projectId,
  scopeId,
  draftProps,
  createAnnotation,
}) {
  const imageSize = hostBaseMap?.getImageSize?.();
  if (!polyline || !imageSize?.width || !imageSize?.height || !scopeId) {
    return null;
  }

  const pointRows = polyline.points.map((point) => ({
    id: nanoid(),
    x: point.x / imageSize.width,
    y: point.y / imageSize.height,
    baseMapId: hostBaseMap.id,
    projectId,
  }));

  const draft = getTemplatelessDraft("POLYLINE", draftProps);
  const annotation = {
    ...draft,
    id: nanoid(),
    type: "POLYLINE",
    isTemplateless: true,
    projectId,
    scopeId,
    listingId: null,
    baseMapId: hostBaseMap.id,
    points: pointRows.map((row) => ({ id: row.id })),
    offsetZ: polyline.offsetZ,
    height: polyline.height,
  };

  const created = await createAnnotation(annotation, {
    pointRowsToSave: pointRows,
  });
  return created ? annotation : null;
}

export const PLAN_POLYLINE_DRAFT_KEY = getTemplatelessDraftKey("POLYLINE");
