import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import getAnnotationTemplateProps from "Features/annotations/utils/getAnnotationTemplateProps";
import { createAutoNumberLabelAllocator } from "Features/annotations/services/getNextAutoNumberLabelAsync";
import requestSubtractOnContactSync from "Features/annotations/services/requestSubtractOnContactSync";

import getVectorBrushItems, {
  VECTOR_BRUSH_REFUSAL,
} from "../utils/getVectorBrushItems";
import { isBaseMapVectorAnnotation } from "../utils/vectorImportSource";

// Positive = counter-clockwise (normalized coordinates: same sign as pixels).
function getSignedArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    area += points[i].x * points[j].y - points[j].x * points[i].y;
  }
  return area / 2;
}

// « Pinceau » (2D) on an imported vector of a base map: creates the
// annotation(s) of the armed template drawn on that vector. The vector is
// reference data and stays untouched; the annotations are ordinary ones, with
// points of their own (the vector's coordinates, read from db.points — never
// from the editor's resolved pixels).
//
// Same options as the brush of the 3D editor (utils/getVectorBrushItems):
// `partType` "FACE" / "EDGE", `edgeScopeMode` and the `clicked` segment say
// which part of the vector is taken; `lineType` ("POLYLINE" / "STRIP") and
// `stripOrientation` what an edge becomes. One click may give several
// annotations (every ring of a vector): all rows are built in memory, then
// written in ONE transaction.
//
// Returns { annotations } or { refusal } (VECTOR_BRUSH_REFUSAL key).
export default async function createAnnotationsFromBaseMapVectorService({
  vectorId,
  template,
  partType,
  edgeScopeMode,
  clicked,
  lineType = "POLYLINE",
  stripOrientation = 1,
  layerId = null,
}) {
  const vector = vectorId ? await db.annotations.get(vectorId) : null;
  if (!vector || vector.deletedAt || !isBaseMapVectorAnnotation(vector))
    return { refusal: VECTOR_BRUSH_REFUSAL.NOT_A_SHAPE };

  const { items: allItems, refusal } = getVectorBrushItems({
    vector,
    partType,
    edgeScopeMode,
    clicked,
  });
  if (refusal) return { refusal };

  // Same part of the vector, same template: a second copy would be an
  // undetectable duplicate (same rule as the brush on an annotation). Parts
  // already created are skipped; nothing left = refusal.
  const createdKeys = new Set(
    (await db.annotations.where("baseMapId").equals(vector.baseMapId).toArray())
      .filter(
        (a) =>
          !a.deletedAt &&
          a.createdFromVectorId === vector.id &&
          a.annotationTemplateId === template.id
      )
      .map((a) => a.createdFromVectorPart)
  );
  const items = allItems.filter((item) => !createdKeys.has(item.key));
  if (!items.length) return { refusal: VECTOR_BRUSH_REFUSAL.ALREADY_CREATED };

  const sourceIds = [
    ...new Set(
      items.flatMap((item) =>
        [item.points, ...item.cuts.map((cut) => cut.points)]
          .flat()
          .map((ref) => ref.id)
      )
    ),
  ];
  const sourceById = new Map();
  (await db.points.bulkGet(sourceIds)).forEach((point) => {
    if (point && !point.deletedAt) sourceById.set(point.id, point);
  });
  if (sourceById.size !== sourceIds.length)
    return { refusal: VECTOR_BRUSH_REFUSAL.NOT_A_SHAPE };

  const templateProps = getAnnotationTemplateProps(template);
  // Template-owned visibility flags are re-derived at read time.
  delete templateProps.hidden;
  delete templateProps.hiddenInLegend;

  const allocateAutoLabel = createAutoNumberLabelAllocator();
  const points = [];
  const annotations = [];
  for (const item of items) {
    // Points of its own, shared inside the annotation only.
    const newIdBySourceId = new Map();
    const copyRing = (ring) =>
      ring.map((ref) => {
        if (!newIdBySourceId.has(ref.id)) {
          const id = nanoid();
          const source = sourceById.get(ref.id);
          newIdBySourceId.set(ref.id, id);
          points.push({
            id,
            x: source.x,
            y: source.y,
            projectId: vector.projectId,
            baseMapId: vector.baseMapId,
            listingId: template.listingId,
          });
        }
        return { id: newIdBySourceId.get(ref.id) };
      });

    const type = item.isFace ? "POLYGON" : lineType;
    const annotation = {
      ...templateProps,
      id: nanoid(),
      projectId: vector.projectId,
      baseMapId: vector.baseMapId,
      listingId: template.listingId,
      annotationTemplateId: template.id,
      label: template.label,
      type,
      points: copyRing(item.points),
      cuts: item.cuts.map((cut) => ({ points: copyRing(cut.points) })),
      closeLine: item.closeLine,
      createdFromVectorId: vector.id,
      createdFromVectorPart: item.key,
      ...(layerId ? { layerId } : {}),
    };
    // Band: inside a closed contour, else on the side of the brush.
    if (type === "STRIP") {
      annotation.stripOrientation = item.closeLine
        ? getSignedArea(item.points.map((ref) => sourceById.get(ref.id))) < 0
          ? -1
          : 1
        : stripOrientation;
    }
    const autoLabel = await allocateAutoLabel({
      listingId: annotation.listingId,
      annotationTemplateId: annotation.annotationTemplateId,
    });
    if (autoLabel) annotation.label = autoLabel;
    annotations.push(annotation);
  }

  const rels = [];
  for (const entry of template.mappingCategories ?? []) {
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

  await db.transaction(
    "rw",
    [db.points, db.annotations, db.relAnnotationMappingCategory],
    async () => {
      await db.points.bulkAdd(points);
      await db.annotations.bulkAdd(annotations);
      if (rels.length) await db.relAnnotationMappingCategory.bulkAdd(rels);
    }
  );

  // « Soustraire au contact »: each new annotation is subtracted from what
  // it touches.
  requestSubtractOnContactSync(annotations.map((a) => a.id));

  return { annotations };
}
