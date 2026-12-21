import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";

import buildVectorizedSectionRows from "../utils/buildVectorizedSectionRows";

// Writes the polylines validated in the « Vectoriser » dialog on the base
// map, as templateless POLYLINE annotations.
//
// One undo step: every row is built in memory, then written in a single
// transaction, with a single annotations update dispatch.
//
// polylines: [{points: [{x, y, joint?}], closed}], metres from the image
// top-left corner (previewBaseMapSectionService parts);
// widthM / heightM: size of the base map image in metres.
// → number of annotations created.
export default async function createBaseMapSectionAnnotationsService({
  baseMap,
  polylines,
  widthM,
  heightM,
  scopeId,
  dispatch,
}) {
  const { newPoints, newAnnotations } = buildVectorizedSectionRows({
    polylines,
    widthM,
    heightM,
    baseMapId: baseMap.id,
    projectId: baseMap.projectId,
    scopeId,
    annotationProps: getTemplatelessDraft("POLYLINE"),
    createId: nanoid,
  });
  if (!newAnnotations.length) return 0;

  await withUndoGroup(async () => {
    await db.transaction("rw", db.points, db.annotations, async () => {
      await db.points.bulkAdd(newPoints);
      await db.annotations.bulkAdd(newAnnotations);
    });
  });
  dispatch?.(triggerAnnotationsUpdate());
  return newAnnotations.length;
}
