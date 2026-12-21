import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import worldToBaseMapNormalized from "Features/baseMaps/js/worldToBaseMapNormalized";
import createAnnotationService from "Features/annotations/services/createAnnotationService";

import buildFaceAnnotationFields from "../utils/buildFaceAnnotationFields";
import resolveHostBaseMap from "../utils/resolveHostBaseMap";
import roundForDisplay from "../utils/roundForDisplay";

// 3D one-click POINT → the SAME row the 2D ONE_CLICK tool commits
// (useHandleCommitDrawing):
//   - one FRESH db.points row (never shared with another annotation),
//     normalized against the host image, referenced by `point: {id}`;
//   - `offsetZ` = the height of the clicked point above the host plane
//     (a point clicked on a wall / on a vertex of an annotation keeps its
//     altitude), template props (fill, variant, size, height…) through
//     buildFaceAnnotationFields.
//
// `position` is {x, y, z, baseMapId?} in world space. The selected base map
// hosts the point (resolveHostBaseMap, `preferSelectedBaseMap`), like the
// other shapes of the drawing tool.
//
// Returns { annotation } or { annotation: null, reason }.
export default async function commitDrawnPointService({
  position,
  baseMaps,
  projectId,
  listingId,
  templateProps,
  layerId = null,
  createAnnotationFn = null,
  // The base map selected in 2D (resolveHostBaseMap).
  preferredBaseMapId = null,
}) {
  const abort = (message, reason = "ABORTED") => {
    console.warn(`[threedDrawing] point commit aborted: ${message}`);
    return { annotation: null, reason };
  };

  if (!position) return abort("needs a position");
  if (!baseMaps?.length) return abort("no base maps available");
  if (!templateProps?.annotationTemplateId)
    return abort("no armed template (annotationTemplateId missing)");

  const host = resolveHostBaseMap({
    vertices: [position],
    baseMaps,
    preferredBaseMapId,
    preferSelectedBaseMap: true,
  });
  if (!host)
    return abort("no host base map (projection failed on every base map)");

  const pN = worldToBaseMapNormalized(position, host);
  if (!pN) return abort(`projection on base map ${host.id} failed`);

  const annotationFields = buildFaceAnnotationFields({
    classifiedShape: "POINT",
    classificationFields: {
      type: "POINT",
      offsetZ: roundForDisplay(pN.offset),
      height: templateProps.height ?? 0,
    },
    templateProps,
  });

  const pointId = nanoid();
  const pointRow = {
    id: pointId,
    x: pN.x,
    y: pN.y,
    baseMapId: host.id,
    projectId,
    listingId,
  };

  const annotation = {
    id: nanoid(),
    projectId,
    listingId,
    annotationTemplateId: templateProps.annotationTemplateId,
    baseMapId: host.id,
    ...(layerId ? { layerId } : {}),
    point: { id: pointId },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...annotationFields,
  };

  // useCreateAnnotation writes the point row in the same transaction; the
  // bare service does not take rows, so write it first.
  if (createAnnotationFn) {
    return {
      annotation: await createAnnotationFn(annotation, {
        pointRowsToSave: [pointRow],
      }),
    };
  }
  await db.points.put(pointRow);
  return { annotation: await createAnnotationService(annotation) };
}
