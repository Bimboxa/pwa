import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { getTemplatelessDraftKey } from "Features/annotations/utils/templatelessAnnotations";
import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";

import getBboxOutlineCorners from "./getBboxOutlineCorners";

/**
 * « Dessiner le contour de la bbox »: one closed POLYLINE per annotation, on
 * the corners of its footprint rectangle (rotation included). The outlines
 * are templateless annotations of the scope (no template, no listing — same
 * rows as the « Dessin » tool, with its remembered line style), so their
 * vertices and segment midpoints are snap targets (centre of a circular
 * object = crossing of the diagonals / of the medians).
 *
 * `annotations` are the RESOLVED annotations (bbox in pixels of the base map
 * image); the corners are written normalized in db.points. One undo step.
 */
export default async function drawBboxOutlineService({
  annotations,
  baseMap,
  projectId,
  scopeId,
  draftProps,
  dispatch,
}) {
  const toast = (message, isError = false) =>
    dispatch?.(setToaster({ message, isError }));

  const imageSize = baseMap?.getImageSize?.() || baseMap?.image?.imageSize;
  if (!imageSize?.width || !imageSize?.height || !scopeId) {
    toast("Fond de plan indisponible", true);
    return { status: "error" };
  }

  const baseProps = {
    ...getTemplatelessDraft("POLYLINE", draftProps, { drawn: true }),
    type: "POLYLINE",
    isTemplateless: true,
    closeLine: true,
    projectId,
    scopeId,
    listingId: null,
    baseMapId: baseMap.id,
  };

  const pointRows = [];
  const annotationRows = [];
  for (const annotation of annotations ?? []) {
    if (annotation.baseMapId && annotation.baseMapId !== baseMap.id) continue;
    const corners = getBboxOutlineCorners(annotation);
    if (!corners) continue;
    const points = corners.map((corner) => {
      const id = nanoid();
      pointRows.push({
        id,
        x: corner.x / imageSize.width,
        y: corner.y / imageSize.height,
        baseMapId: baseMap.id,
        projectId,
        listingId: null,
      });
      return { id };
    });
    annotationRows.push({ ...baseProps, id: nanoid(), points });
  }

  if (annotationRows.length === 0) {
    toast("Aucune emprise à dessiner", true);
    return { status: "nothing_to_draw" };
  }

  await withUndoGroup(async () => {
    await db.transaction("rw", [db.annotations, db.points], async () => {
      await db.points.bulkAdd(pointRows);
      await db.annotations.bulkAdd(annotationRows);
    });
  });
  dispatch?.(triggerAnnotationsUpdate());

  toast(
    annotationRows.length > 1
      ? `${annotationRows.length} contours dessinés`
      : "Contour dessiné"
  );
  return { status: "done", annotationIds: annotationRows.map((row) => row.id) };
}

export const BBOX_OUTLINE_DRAFT_KEY = getTemplatelessDraftKey("POLYLINE");
