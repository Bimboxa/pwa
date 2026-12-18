import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import getAnnotationTemplateCode from "Features/annotations/utils/getAnnotationTemplateCode";
import { createAutoNumberLabelAllocator } from "Features/annotations/services/getNextAutoNumberLabelAsync";
import getEntityPureDataAndFilesDataByKey from "Features/entities/utils/getEntityPureDataAndFilesDataByKey";

// Model files (.obj / .glb) dropped on the 3D scene and kept as objects: each
// one becomes an OBJECT_3D annotation template (which owns the glb, stored in
// db.files) + one annotation of that template, in the target listing.
//
// Everything lands in ONE Dexie transaction — the listing too when it does
// not exist yet (`newListing`) — so the live queries re-run once. The caller
// dispatches its triggers once, after the call.
//
//   items       [{ label, object3D (entity field, with its File), baseMapId,
//                  bbox, offsetZ?, layerId? }]
//   listingId   target listing, OR
//   newListing  listing row to create along (must carry its id)
//
// Returns { listingId, annotations: [{ id, annotationTemplateId }] }.
export default async function createObject3DDropAnnotationsService({
  items,
  listingId: listingIdProp,
  newListing,
  projectId,
  createdBy,
}) {
  const listingId = newListing?.id ?? listingIdProp;
  if (!items?.length || !listingId || !projectId) return null;

  // ── rows, built before the transaction (file reads are not Dexie work:
  // awaiting them inside a transaction would commit it early) ──────────────

  // Auto-numbered labels of a listing that numbers its annotations (a new
  // listing or a new template never does).
  const allocateAutoLabel = newListing
    ? null
    : createAutoNumberLabelAllocator();

  const fileRows = [];
  const templateRows = [];
  const annotationRows = [];

  for (const item of items) {
    const templateId = nanoid();
    const templateDraft = {
      id: templateId,
      drawingShape: "OBJECT_3D",
      object3D: item.object3D,
      label: item.label,
      projectId,
      listingId,
    };
    const { pureData, filesDataByKey } =
      await getEntityPureDataAndFilesDataByKey(templateDraft, {
        entityId: templateId,
        projectId,
        listingId,
        listingTable: "annotationTemplates",
        createdBy,
      });
    fileRows.push(...Object.values(filesDataByKey ?? {}).flat());

    templateRows.push({
      id: templateId,
      createdBy,
      listingId,
      ...pureData,
      code: getAnnotationTemplateCode({
        annotation: templateDraft,
        listingKey: listingId,
      }),
    });

    const autoLabel = allocateAutoLabel
      ? await allocateAutoLabel({ listingId, annotationTemplateId: null })
      : null;

    annotationRows.push({
      id: nanoid(),
      createdBy,
      projectId,
      listingId,
      annotationTemplateId: templateId,
      type: "OBJECT_3D",
      drawingShape: "OBJECT_3D",
      label: autoLabel ?? item.label,
      // same reference as the template (fileName = db.files key)
      object3D: pureData.object3D,
      baseMapId: item.baseMapId,
      bbox: item.bbox,
      ...(Number.isFinite(item.offsetZ) ? { offsetZ: item.offsetZ } : {}),
      ...(item.layerId ? { layerId: item.layerId } : {}),
    });
  }

  // ── single write ────────────────────────────────────────────────────────

  await db.transaction(
    "rw",
    [db.listings, db.files, db.annotationTemplates, db.annotations],
    async () => {
      if (newListing) await db.listings.add({ ...newListing, createdBy });
      if (fileRows.length > 0) await db.files.bulkPut(fileRows);
      await db.annotationTemplates.bulkAdd(templateRows);
      await db.annotations.bulkAdd(annotationRows);
    }
  );

  return {
    listingId,
    annotations: annotationRows.map((row) => ({
      id: row.id,
      annotationTemplateId: row.annotationTemplateId,
    })),
  };
}
