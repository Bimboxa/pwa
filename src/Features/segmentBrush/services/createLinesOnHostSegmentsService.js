import { withUndoGroup } from "App/db/undoManager";

import { createAutoNumberLabelAllocator } from "Features/annotations/services/getNextAutoNumberLabelAsync";
import requestSubtractOnContactSync from "Features/annotations/services/requestSubtractOnContactSync";
import { loadHostPartsContext } from "Features/hostParts/services/hostPartRows";
import { getModelPointsById } from "Features/hostParts/utils/buildHostPartsModel";
import getPolygonSegments from "Features/hostParts/utils/getPolygonSegments";

import {
  SEGMENT_BRUSH_REASONS,
  buildIndependentLineRows,
  writeIndependentLineRows,
} from "./brushLineRows";
import chainBrushSegments from "../utils/chainBrushSegments";

/**
 * 2D « Pinceau » armed with a Ligne template and « Créer une annotation »,
 * click on a segment of a POLYGON: creates INDEPENDENT line annotations of
 * the armed template along the segments the click covers (edge scope) —
 * points of their own, no link to the polygon (the default click paints a
 * linked part instead: hostParts/services/paintHostPartService).
 *
 * Segments running end to end give ONE line (a whole contour: one closed
 * line). A line where an annotation of the template already lies is
 * skipped. One transaction.
 *
 * partKeys: keys of the covered segments (getPolygonSegments);
 * lineType / stripOrientation: « Annotation créée » of the drawing helper;
 * metrics: { imageWidth, imageHeight, meterByPx } (duplicate guard).
 *
 * => { status: "done", action: "CREATED", annotationIds, skippedCount }
 *  | { status: "refused", reason } (SEGMENT_BRUSH_REASONS)
 */
export default async function createLinesOnHostSegmentsService({
  hostId,
  partKeys,
  template,
  lineType = "POLYLINE",
  stripOrientation = 1,
  metrics = null,
}) {
  const refused = (reason) => ({ status: "refused", reason });
  const { host, model } = await loadHostPartsContext(hostId);
  if (!host || !model) return refused(SEGMENT_BRUSH_REASONS.NOT_FOUND);

  const keys = new Set(partKeys ?? []);
  const segments = getPolygonSegments(model).filter((s) => keys.has(s.key));
  if (!segments.length) return refused(SEGMENT_BRUSH_REASONS.NOT_FOUND);

  const byId = getModelPointsById(model);
  const typeById = new Map();
  const positionsById = new Map();
  for (const [id, point] of byId) {
    positionsById.set(id, { x: point.x, y: point.y });
    if (point.type) typeById.set(id, point.type);
  }

  const built = await buildIndependentLineRows({
    host,
    chains: chainBrushSegments(segments, typeById),
    positionsById,
    template,
    lineType,
    stripOrientation,
    metrics,
    allocateAutoLabel: createAutoNumberLabelAllocator(),
  });
  if (!built.annotations.length) {
    return refused(
      built.skippedCount
        ? SEGMENT_BRUSH_REASONS.DUPLICATE
        : SEGMENT_BRUSH_REASONS.NOT_FOUND
    );
  }
  await withUndoGroup(() => writeIndependentLineRows(built));
  const annotationIds = built.annotations.map((a) => a.id);
  requestSubtractOnContactSync(annotationIds);
  return {
    status: "done",
    action: "CREATED",
    annotationIds,
    skippedCount: built.skippedCount,
  };
}
