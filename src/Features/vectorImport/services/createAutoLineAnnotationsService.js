import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import getAnnotationTemplateProps from "Features/annotations/utils/getAnnotationTemplateProps";
import { createAutoNumberLabelAllocator } from "Features/annotations/services/getNextAutoNumberLabelAsync";
import requestSubtractOnContactSync from "Features/annotations/services/requestSubtractOnContactSync";
import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";

// « Ligne auto »: creates the annotations of the walls read from the vectors
// of a base map (utils/detectAutoLines), as ONE batch — every row built in
// memory, one transaction with bulk writes, one undo step. The caller
// dispatches triggerAnnotationsUpdate once.
//
// `lines`: [{ type ("STRIP" | "POLYLINE"), points [{ x, y, type? }] in editor
// pixels, strokeWidthCm, stripOrientation? }] — already joined, so nothing
// is edited afterwards. `imageSize`: the reference size the pixels are read
// against (points are stored normalized).
//
// With a `template` the annotations are ordinary ones of that template (its
// listing, its style, its mapping categories); without one they are
// annotations without template of the scope, at 80 % opacity. Either way each annotation
// carries the measured thickness of its wall (strokeWidth in cm).
//
// Returns { annotations }.
//
// Two steps, exported for the callers that write the rows inside their own
// batch (hover « Ligne auto »: the new line is joined with the existing
// annotations in the same transaction):
//   - buildAutoLineRecords: every row in memory ({ points, annotations,
//     rels }), nothing written. A line may carry its own `id` and its points
//     their own `id` (ids known before the write, for the join pass).
//   - writeAutoLineRecords: one transaction, one undo step.
export async function buildAutoLineRecords({
  lines,
  baseMapId,
  projectId,
  scopeId = null,
  imageSize,
  template = null,
  layerId = null,
}) {
  const { width, height } = imageSize ?? {};
  if (!lines?.length || !baseMapId || !(width > 0) || !(height > 0))
    return { points: [], annotations: [], rels: [] };

  let baseProps;
  if (template) {
    baseProps = {
      ...getAnnotationTemplateProps(template),
      listingId: template.listingId,
      annotationTemplateId: template.id,
      label: template.label,
    };
    // Template-owned visibility flags are re-derived at read time.
    delete baseProps.hidden;
    delete baseProps.hiddenInLegend;
  } else {
    baseProps = {
      // Same 0.8 opacity as the lines drawn without template (the band of a
      // STRIP reads strokeOpacity too): the vectors stay readable underneath.
      ...getTemplatelessDraft("POLYLINE", undefined, { drawn: true }),
      isTemplateless: true,
      scopeId,
      listingId: null,
    };
  }
  const listingId = baseProps.listingId ?? null;

  const allocateAutoLabel = template ? createAutoNumberLabelAllocator() : null;
  const points = [];
  const annotations = [];
  for (const line of lines) {
    if (!(line?.points?.length >= 2)) continue;
    const refs = line.points.map((point) => {
      const id = point.id ?? nanoid();
      points.push({
        id,
        x: point.x / width,
        y: point.y / height,
        projectId,
        baseMapId,
        ...(listingId ? { listingId } : {}),
      });
      // The middle point of an arc keeps its "circle" type on the ref.
      return point.type === "circle" ? { id, type: "circle" } : { id };
    });
    const type = line.type === "STRIP" ? "STRIP" : "POLYLINE";
    const annotation = {
      ...baseProps,
      id: line.id ?? nanoid(),
      projectId,
      baseMapId,
      type,
      points: refs,
      // « Contour auto »: a contour closing on itself is a closed band.
      closeLine: type === "STRIP" && Boolean(line.closeLine),
      strokeWidth: line.strokeWidthCm,
      strokeWidthUnit: "CM",
      createdFromAutoLine: true,
      ...(type === "STRIP" && {
        stripOrientation: line.stripOrientation < 0 ? -1 : 1,
      }),
      ...(layerId ? { layerId } : {}),
    };
    if (allocateAutoLabel) {
      const autoLabel = await allocateAutoLabel({
        listingId: annotation.listingId,
        annotationTemplateId: annotation.annotationTemplateId,
      });
      if (autoLabel) annotation.label = autoLabel;
    }
    annotations.push(annotation);
  }
  const rels = [];
  for (const entry of template?.mappingCategories ?? []) {
    if (typeof entry !== "string") continue;
    const parts = entry.split(":");
    if (parts.length !== 2) continue;
    for (const annotation of annotations) {
      rels.push({
        id: nanoid(),
        annotationId: annotation.id,
        projectId: annotation.projectId,
        nomenclatureKey: parts[0].trim(),
        categoryKey: parts[1].trim(),
        source: "annotationTemplate",
      });
    }
  }

  return { points, annotations, rels };
}

export async function writeAutoLineRecords({ points, annotations, rels }) {
  if (!annotations?.length) return;
  await withUndoGroup(() =>
    db.transaction(
      "rw",
      [db.points, db.annotations, db.relAnnotationMappingCategory],
      async () => {
        await db.points.bulkAdd(points);
        await db.annotations.bulkAdd(annotations);
        if (rels?.length) await db.relAnnotationMappingCategory.bulkAdd(rels);
      }
    )
  );
}

export default async function createAutoLineAnnotationsService(args) {
  const records = await buildAutoLineRecords(args);
  const { annotations } = records;
  if (!annotations.length) return { annotations };
  await writeAutoLineRecords(records);

  // « Soustraire au contact »: each new annotation is subtracted from what
  // it touches.
  requestSubtractOnContactSync(annotations.map((a) => a.id));

  return { annotations };
}
