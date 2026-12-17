import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import { resolveDrawingShape } from "Features/annotations/constants/drawingShapeConfig";
import getNextAutoNumberLabelAsync, {
  createAutoNumberLabelAllocator,
} from "Features/annotations/services/getNextAutoNumberLabelAsync";
import requestSubtractOnContactSync from "Features/annotations/services/requestSubtractOnContactSync";
import getAnnotationTemplateChangeUpdates from "Features/annotations/utils/getAnnotationTemplateChangeUpdates";
import { buildMappingRels } from "Features/hostParts/services/hostPartRows";
import { planIsolateSegment } from "Features/isolateSegment/services/isolateSegmentService";
import reflowOpeningsForHost from "Features/mapEditor/services/reflowOpeningsForHostService";
import getTemplateDefaultLineType from "Features/mapEditor/utils/getTemplateDefaultLineType";
import { copyMeshPaintsForSplit } from "Features/meshPaint/services/copyMeshPaintsService";

import {
  SEGMENT_BRUSH_REASONS,
  buildIndependentLineRows,
  writeIndependentLineRows,
} from "./brushLineRows";
import getLineBrushRange from "../utils/getLineBrushRange";

const LINE_TYPES = ["POLYLINE", "STRIP"];
const TEMPLATE_REL_SOURCE = "annotationTemplate";

const isLive = (row) => Boolean(row) && !row.deletedAt;
const refused = (reason) => ({ status: "refused", reason });

/**
 * « Pinceau » armed with a Ligne template, click on a segment of a POLYLINE
 * / STRIP annotation (2D and 3D editors — see ../README.md).
 *
 * The edge scope says what the click covers (utils/getLineBrushRange): the
 * clicked segment, or the whole line.
 *
 *   - createAnnotation false (default, « peindre »): the covered part TAKES
 *     the armed template. The whole line → a template change. A part of a
 *     longer line → the line is cut at both ends of the part (same pieces as
 *     « Isoler un segment »: shared cut vertices, flags / glued openings /
 *     painted parts distributed, the longest remaining piece keeps the
 *     annotation) and the part is created with the armed template;
 *   - createAnnotation true (« Créer une annotation »): the line is left
 *     alone and an independent annotation of the armed template (points of
 *     its own) is created on the covered part — none when one already lies
 *     there.
 *
 * Never onto the template the line already carries. Every write of a click
 * lands in ONE Dexie transaction (one undo step, one liveQuery pass); the
 * caller dispatches triggerAnnotationsUpdate once.
 *
 * pointIdA / pointIdB: the two ends of the clicked segment;
 * metrics: { imageWidth, imageHeight, meterByPx } of the base map (null:
 *   no scale — no duplicate guard, no reflow);
 * lineType / stripOrientation: what a created annotation is (« Annotation
 *   créée » of the drawing helper).
 *
 * => { status: "done", action: "CONVERTED" | "CREATED", annotationId }
 *  | { status: "refused", reason } (SEGMENT_BRUSH_REASONS, or a reason of
 *    isolateSegmentService)
 */
export default async function brushLineHostService({
  hostId,
  pointIdA,
  pointIdB,
  edgeScopeMode,
  template,
  createAnnotation = false,
  lineType = "POLYLINE",
  stripOrientation = 1,
  metrics = null,
}) {
  const host = await db.annotations.get(hostId);
  if (!isLive(host)) return refused(SEGMENT_BRUSH_REASONS.NOT_FOUND);
  if (
    !template ||
    resolveDrawingShape(template) !== "POLYLINE" ||
    !LINE_TYPES.includes(host.type) ||
    host.isMesh3d
  )
    return refused(SEGMENT_BRUSH_REASONS.TYPE);
  if (host.annotationTemplateId === template.id)
    return refused(SEGMENT_BRUSH_REASONS.SAME_TEMPLATE);

  const range = getLineBrushRange(
    host.points ?? [],
    host.closeLine === true,
    pointIdA,
    pointIdB,
    edgeScopeMode
  );
  if (!range) return refused(SEGMENT_BRUSH_REASONS.NOT_FOUND);

  const imageSize = metrics
    ? { width: metrics.imageWidth, height: metrics.imageHeight }
    : null;

  // ── « Créer une annotation »: an independent copy of the part ──────────
  if (createAnnotation) {
    const ids = range.refs.map((ref) => ref?.id).filter(Boolean);
    const rows = await db.points.bulkGet(ids);
    const positionsById = new Map();
    rows.forEach((row) => {
      if (isLive(row) && Number.isFinite(row.x))
        positionsById.set(row.id, { x: row.x, y: row.y });
    });
    const type = lineType === "STRIP" ? "STRIP" : "POLYLINE";
    const built = await buildIndependentLineRows({
      host,
      chains: [{ refs: range.refs, closeLine: range.closeLine }],
      positionsById,
      template,
      lineType: type,
      // a band copied from a band stays on its side
      stripOrientation:
        host.type === "STRIP" && type === "STRIP"
          ? (host.stripOrientation ?? 1)
          : stripOrientation,
      metrics,
      keepRefProps: true,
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
    requestSubtractOnContactSync(built.annotations.map((a) => a.id));
    return {
      status: "done",
      action: "CREATED",
      annotationId: built.annotations[0].id,
    };
  }

  // ── « Peindre »: the part takes the armed template ─────────────────────
  // Same rule as the brush on a whole annotation (useTemplateBrushClick):
  // a line becomes a band or a plain line after the template's « Outil par
  // défaut », its points kept as is.
  const type = getTemplateDefaultLineType(template);
  const label = await getNextAutoNumberLabelAsync({
    listingId: template.listingId,
    annotationTemplateId: template.id,
  });
  const baseMapLike = { getMeterByPx: () => metrics?.meterByPx };
  const getTemplateFields = (row) => {
    const updates = getAnnotationTemplateChangeUpdates({
      annotation: row,
      template,
      baseMap: baseMapLike,
    });
    delete updates.id;
    if (type !== row.type) updates.type = type;
    else delete updates.type;
    if (label) updates.label = label;
    return updates;
  };
  const templateRels = (annotationId) =>
    buildMappingRels({ annotationId, projectId: host.projectId, template });
  const hostTemplateRels = (
    await db.relAnnotationMappingCategory
      .where("annotationId")
      .equals(host.id)
      .toArray()
  ).filter((rel) => isLive(rel) && rel.source === TEMPLATE_REL_SOURCE);

  let convertedId = host.id;
  let newIds = [];
  if (range.whole) {
    const updates = getTemplateFields(host);
    await withUndoGroup(() =>
      db.transaction(
        "rw",
        [db.annotations, db.relAnnotationMappingCategory],
        async () => {
          await db.annotations.update(host.id, updates);
          if (hostTemplateRels.length)
            await db.relAnnotationMappingCategory.bulkDelete(
              hostTemplateRels.map((rel) => rel.id)
            );
          const rels = templateRels(host.id);
          if (rels.length) await db.relAnnotationMappingCategory.bulkAdd(rels);
        }
      )
    );
  } else {
    const plan = await planIsolateSegment({
      annotation: host,
      segmentStartPointId: range.startPointId,
      imageSize,
    });
    if (plan.status !== "planned") return plan;
    convertedId = plan.isolatedId;
    newIds = plan.newIds;

    const rels = [];
    const newRows = plan.newRows.map((row) => {
      if (row.id !== plan.isolatedId) {
        // the other remaining piece: a copy of the line, template included
        for (const rel of hostTemplateRels)
          rels.push({ ...rel, id: nanoid(), annotationId: row.id });
        return row;
      }
      rels.push(...templateRels(row.id));
      return {
        ...row,
        ...getTemplateFields(row),
        annotationTemplateProps: { label: template.label },
      };
    });

    await withUndoGroup(() =>
      db.transaction(
        "rw",
        [
          db.annotations,
          db.relAnnotationMappingCategory,
          db.relAnnotationOpenings,
        ],
        async () => {
          await db.annotations.update(host.id, plan.keptUpdate);
          await db.annotations.bulkAdd(newRows);
          if (rels.length) await db.relAnnotationMappingCategory.bulkAdd(rels);
          for (const { id, hostAnnotationId } of plan.relUpdates)
            await db.relAnnotationOpenings.update(id, { hostAnnotationId });
        }
      )
    );

    try {
      await copyMeshPaintsForSplit({
        sourceHostId: host.id,
        newHostIds: newIds,
        metrics,
      });
    } catch (e) {
      console.error("[segmentBrush] mesh paints copy failed", e);
    }
  }

  // The glued openings follow the pieces / the new width of their host.
  if (host.projectId && metrics) {
    try {
      await reflowOpeningsForHost({
        hostIds: [host.id, ...newIds],
        projectId: host.projectId,
        imageSize,
        meterByPx: metrics.meterByPx,
      });
    } catch (e) {
      console.error("[segmentBrush] openings reflow failed", e);
    }
  }
  requestSubtractOnContactSync([convertedId]);

  return { status: "done", action: "CONVERTED", annotationId: convertedId };
}
