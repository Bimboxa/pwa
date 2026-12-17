import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import getAnnotationTemplateProps from "Features/annotations/utils/getAnnotationTemplateProps";
import { buildMappingRels } from "Features/hostParts/services/hostPartRows";
import findSamePlace2dAnnotationService from "Features/meshPaint/services/findSamePlace2dAnnotationService";

// Why a click of the brush on a segment wrote nothing.
export const SEGMENT_BRUSH_REASONS = {
  NOT_FOUND: "NOT_FOUND", // host or segment gone
  TYPE: "TYPE", // not a line / not a line template
  SAME_TEMPLATE: "SAME_TEMPLATE", // the line already carries the template
  DUPLICATE: "DUPLICATE", // an annotation of the template is already there
  FAILED: "FAILED",
};

// Positive = counter-clockwise (normalized coordinates: same sign as pixels).
function getSignedArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    area += points[i].x * points[j].y - points[j].x * points[i].y;
  }
  return area / 2;
}

// Rows of the INDEPENDENT line annotations the brush creates along `chains`
// (« Créer une annotation »): points of their own (copies of the source
// positions), the armed template, the base map / layer / altitude of the
// host. Nothing is written here.
//
// host: raw row the chains come from (projectId, baseMapId, layerId,
//   offsetZ); chains: [{ refs: [{ id, type?, …}], closeLine }];
// positionsById: Map(pointId → { x, y }) NORMALIZED (db.points);
// lineType: "POLYLINE" | "STRIP"; stripOrientation: side of an open band (a
//   closed one goes inside its contour); metrics: { imageWidth, imageHeight,
//   meterByPx } of the base map, for the duplicate guard (null: no guard);
// keepRefProps: the refs keep their own fields (per-point offsets of a
//   line host).
//
// A chain where an annotation of the template already lies is skipped
// (findSamePlace2dAnnotationService).
// => { points, annotations, rels, skippedCount }
export async function buildIndependentLineRows({
  host,
  chains,
  positionsById,
  template,
  lineType = "POLYLINE",
  stripOrientation = 1,
  metrics = null,
  keepRefProps = false,
  allocateAutoLabel,
}) {
  const templateProps = getAnnotationTemplateProps(template);
  // Template-owned visibility flags are re-derived at read time.
  delete templateProps.hidden;
  delete templateProps.hiddenInLegend;
  const type = lineType === "STRIP" ? "STRIP" : "POLYLINE";

  const points = [];
  const annotations = [];
  const rels = [];
  let skippedCount = 0;
  for (const chain of chains ?? []) {
    const located = chain.refs.filter((ref) => positionsById.has(ref.id));
    if (located.length < 2) continue;
    const closeLine = Boolean(chain.closeLine) && located.length >= 3;
    const normalizedPoints = located.map((ref) => ({
      ...positionsById.get(ref.id),
      type: ref.type,
    }));

    const existingId = await findSamePlace2dAnnotationService({
      baseMapId: host.baseMapId,
      metrics,
      annotationTemplateId: template.id,
      type,
      closeLine,
      normalizedPoints,
    });
    if (existingId) {
      skippedCount += 1;
      continue;
    }

    const annotation = {
      ...templateProps,
      id: nanoid(),
      projectId: host.projectId,
      baseMapId: host.baseMapId,
      listingId: template.listingId ?? host.listingId,
      annotationTemplateId: template.id,
      label: template.label,
      type,
      points: located.map((ref, i) => {
        const id = nanoid();
        points.push({
          id,
          x: normalizedPoints[i].x,
          y: normalizedPoints[i].y,
          projectId: host.projectId,
          baseMapId: host.baseMapId,
          listingId: template.listingId ?? host.listingId,
        });
        if (keepRefProps) return { ...ref, id };
        return ref.type ? { id, type: ref.type } : { id };
      }),
      closeLine,
    };
    if (host.layerId) annotation.layerId = host.layerId;
    // Same altitude as its source: the copy lies where the segment is.
    if (Number.isFinite(host.offsetZ) && host.offsetZ !== 0)
      annotation.offsetZ = host.offsetZ;
    if (type === "STRIP") {
      annotation.stripOrientation = closeLine
        ? getSignedArea(normalizedPoints) < 0
          ? -1
          : 1
        : stripOrientation < 0
          ? -1
          : 1;
    }
    const autoLabel = await allocateAutoLabel({
      listingId: annotation.listingId,
      annotationTemplateId: template.id,
    });
    if (autoLabel) annotation.label = autoLabel;
    annotations.push(annotation);
    rels.push(
      ...buildMappingRels({
        annotationId: annotation.id,
        projectId: host.projectId,
        template,
      })
    );
  }
  return { points, annotations, rels, skippedCount };
}

// Writes the rows of buildIndependentLineRows in ONE transaction.
export async function writeIndependentLineRows({ points, annotations, rels }) {
  await db.transaction(
    "rw",
    [db.points, db.annotations, db.relAnnotationMappingCategory],
    async () => {
      await db.points.bulkAdd(points);
      await db.annotations.bulkAdd(annotations);
      if (rels.length) await db.relAnnotationMappingCategory.bulkAdd(rels);
    }
  );
}
