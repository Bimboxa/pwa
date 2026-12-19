import { nanoid } from "@reduxjs/toolkit";
import { generateKeyBetween } from "fractional-indexing";

import db from "App/db/db";
import { withoutUndo, withUndoGroup } from "App/db/undoManager";

import {
  getDefaultsForShape,
  resolveDrawingShape,
} from "Features/annotations/constants/drawingShapeConfig";
import { createAutoNumberLabelAllocator } from "Features/annotations/services/getNextAutoNumberLabelAsync";
import getAnnotationTemplateCode from "Features/annotations/utils/getAnnotationTemplateCode";
import getNewAnnotationPropsFromAnnotationTemplate from "Features/annotations/utils/getNewAnnotationPropsFromAnnotationTemplate";
import { buildMesh3dStorage } from "Features/annotationMesh3d/services/writeMesh3dService";
import buildFaceAnnotationFields from "Features/threedDrawing/utils/buildFaceAnnotationFields";

import buildGlbElementMesh3d from "../utils/buildGlbElementMesh3d";

const normalizeLabel = (label) => (label ?? "").trim().toLowerCase();

// Leaves the main thread between two layers: the conversion of a large model
// is synchronous work, the dialog spinner must keep turning.
const yieldToUi = () => new Promise((resolve) => setTimeout(resolve, 0));

// A layered GLB (docs/threed/GLB_LAYERS.md), dropped on the 3D scene or
// turned into a « Scène 3D » base map: one
// POLYGON annotation template per layer and one annotation mesh (`isMesh3d`)
// per element, in the target listing.
//
//   layers      [{ label, color, opacity?, templateProps?, elements:
//               [{ label, positions }] }] — the layers kept by the user;
//               positions: triangle soup in the glTF frame (getGlbLayers)
//   toLocal     glTF frame -> LOCAL frame of the base map (getGlbDropToLocal
//               / getGlbSceneToLocal)
//   metrics     { imageWidth, imageHeight, meterByPx } of the base map
//               (getBaseMapForRender)
//   listingId   target listing, OR
//   newListing  listing row to create along (must carry its id)
//
// A layer whose name matches a live POLYGON template of the listing reuses
// that template: importing a new version of a model does not duplicate them.
//
// Everything lands in ONE Dexie transaction and ONE undo step (the
// annotations — templates are not undoable). The caller dispatches its
// triggers once, after the call.
//
// Returns { listingId, templateCount, reusedTemplateCount, annotations:
// [{ id, annotationTemplateId }], skippedCount } — skippedCount: elements
// that could not be turned into a mesh — or null when nothing was created.
export default async function createGlbLayersAnnotationsService({
  layers,
  toLocal,
  metrics,
  baseMapId,
  listingId: listingIdProp,
  newListing,
  projectId,
  layerId,
  createdBy,
}) {
  const listingId = newListing?.id ?? listingIdProp;
  if (!layers?.length || !toLocal || !metrics) return null;
  if (!baseMapId || !listingId || !projectId) return null;

  // ── rows, built before the transaction ──────────────────────────────────

  const existingTemplates = newListing
    ? []
    : (
        await db.annotationTemplates
          .where("listingId")
          .equals(listingId)
          .toArray()
      ).filter((template) => !template.deletedAt);
  const reusableByLabel = new Map();
  for (const template of existingTemplates) {
    if (resolveDrawingShape(template) !== "POLYGON") continue;
    const key = normalizeLabel(template.label);
    if (key && !reusableByLabel.has(key)) reusableByLabel.set(key, template);
  }
  let lastOrderIndex =
    existingTemplates
      .map((template) => template.orderIndex)
      .filter(Boolean)
      .sort()
      .pop() ?? null;

  // Auto-numbered labels of a listing that numbers its annotations (a new
  // listing never does).
  const allocateAutoLabel = newListing
    ? null
    : createAutoNumberLabelAllocator();

  const polygonDefaults = getDefaultsForShape("POLYGON");
  const now = new Date().toISOString();

  const templateRows = [];
  const pointRows = [];
  const annotationRows = [];
  let reusedTemplateCount = 0;
  let skippedCount = 0;

  for (const layer of layers) {
    await yieldToUi();

    const rows = [];
    let template = reusableByLabel.get(normalizeLabel(layer.label)) ?? null;
    const isReused = Boolean(template);
    if (!template) {
      const fillColor = layer.color ?? polygonDefaults.fillColor;
      const draft = {
        id: nanoid(),
        projectId,
        listingId,
        label: layer.label,
        type: "POLYGON",
        drawingShape: "POLYGON",
        fillColor,
        strokeColor: fillColor,
        // The 3D render follows the material: opaque, or see-through like a
        // glazing — which also shows in 2D.
        opacity3D: layer.opacity ?? 1,
        ...(layer.opacity < 1 ? { fillOpacity: layer.opacity } : {}),
        ...(layer.templateProps ?? {}),
      };
      lastOrderIndex = generateKeyBetween(lastOrderIndex, null);
      template = {
        ...draft,
        createdBy,
        orderIndex: lastOrderIndex,
        code: getAnnotationTemplateCode({
          annotation: draft,
          listingKey: listingId,
        }),
      };
    }
    const templateProps = getNewAnnotationPropsFromAnnotationTemplate(template);

    for (const element of layer.elements) {
      const mesh = buildGlbElementMesh3d({
        positions: element.positions,
        toLocal,
      });
      const storage = mesh
        ? buildMesh3dStorage({
            mesh,
            baseOffsetZ: 0,
            metrics,
            baseMapId,
            projectId,
            listingId,
          })
        : null;
      if (!storage) {
        skippedCount += 1;
        continue;
      }
      const {
        pointRows: elementPointRows,
        mesh3d,
        offsetZ,
        points,
        cuts,
        mesh3dPlanIsSegment,
      } = storage;

      const autoLabel = allocateAutoLabel
        ? await allocateAutoLabel({
            listingId,
            annotationTemplateId: isReused ? template.id : null,
          })
        : null;

      pointRows.push(...elementPointRows);
      rows.push({
        id: nanoid(),
        projectId,
        listingId,
        annotationTemplateId: template.id,
        baseMapId,
        ...(layerId ? { layerId } : {}),
        createdBy,
        createdAt: now,
        updatedAt: now,
        ...buildFaceAnnotationFields({
          classifiedShape: "POLYGON",
          classificationFields: { type: "POLYGON", offsetZ, height: 0 },
          templateProps,
        }),
        label: autoLabel ?? (element.label || layer.label),
        isMesh3d: true,
        mesh3d,
        points,
        cuts,
        mesh3dPlanIsSegment,
      });
    }

    // A layer none of whose elements could be converted leaves no template.
    if (rows.length === 0) continue;
    if (isReused) reusedTemplateCount += 1;
    else templateRows.push(template);
    annotationRows.push(...rows);
  }

  if (annotationRows.length === 0) return null;

  // ── single write ────────────────────────────────────────────────────────

  await withUndoGroup(() =>
    db.transaction(
      "rw",
      [db.listings, db.annotationTemplates, db.points, db.annotations],
      async () => {
        if (newListing) await db.listings.add({ ...newListing, createdBy });
        if (templateRows.length > 0) {
          await db.annotationTemplates.bulkAdd(templateRows);
        }
        // Like every annotation mesh: the plan projection points stay out of
        // the undo stack, so undoing removes the annotations only.
        await withoutUndo(() => db.points.bulkAdd(pointRows));
        await db.annotations.bulkAdd(annotationRows);

        const listing = newListing ? null : await db.listings.get(listingId);
        if (listing?.sortedAnnotationIds) {
          await db.listings.update(listingId, {
            sortedAnnotationIds: [
              ...listing.sortedAnnotationIds,
              ...annotationRows.map((row) => row.id),
            ],
          });
        }
      }
    )
  );

  return {
    listingId,
    templateCount: templateRows.length,
    reusedTemplateCount,
    skippedCount,
    annotations: annotationRows.map((row) => ({
      id: row.id,
      annotationTemplateId: row.annotationTemplateId,
    })),
  };
}
