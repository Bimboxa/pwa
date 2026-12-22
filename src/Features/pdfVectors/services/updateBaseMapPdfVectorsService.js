import { getDocument } from "pdfjs-dist";
import { GlobalWorkerOptions } from "pdfjs-dist/build/pdf";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker?url";
import { nanoid } from "@reduxjs/toolkit";

import db, { withSystemWrite } from "App/db/db";
import { withoutUndo } from "App/db/undoManager";

import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";
import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import { notifyLocalChange } from "Features/remoteScopeConfigurations/services/localChangeTracker";

import { PDFJS_DOC_PARAMS } from "Features/pdf/utils/pdfjsParams";
import repairPdfPageLayers from "Features/pdf/utils/repairPdfPageLayers";
import { resolveDetailResource } from "Features/baseMaps/services/detailBaseMapUtils";
import { findPdfVersion } from "Features/baseMaps/services/regenerateBaseMapFromPdfPageService";
import {
  normalizeBbox,
  normalizeRotation,
} from "Features/baseMaps/utils/baseMapFrameTransform";

import { buildPdfPageVectorPack } from "./pdfPageVectorsService";

GlobalWorkerOptions.workerSrc = pdfjsWorker;

const POINTS_PER_INCH = 72;
const NO_SOURCE_S =
  "PDF source absent : rechargez-le depuis le panneau Ressources.";

// What « Modifier les vecteurs » needs of a base map made of a PDF page:
// its record, the page (number, absolute rotation, crop), the reference
// size of its image and the image file of the PDF version (preview).
// Throws (French message) when the base map does not come from a kept PDF.
export async function getBaseMapPdfVectorsSource(baseMapId) {
  const record = await db.baseMaps.get(baseMapId);
  const createdFrom = record?.createdFrom;
  if (createdFrom?.type !== "PDF_PAGE") {
    throw new Error("Ce fond de plan n'a pas été créé depuis un PDF conservé.");
  }
  const versions = (
    await db.baseMapVersions.where("baseMapId").equals(baseMapId).toArray()
  ).filter((v) => !v.deletedAt);
  const pdfVersion = findPdfVersion(record, versions);
  const imageSize = {
    width: record.refWidth ?? pdfVersion?.image?.imageSize?.width,
    height: record.refHeight ?? pdfVersion?.image?.imageSize?.height,
  };
  if (!imageSize.width || !imageSize.height) {
    throw new Error("Taille de référence du fond de plan inconnue.");
  }
  return {
    record,
    pageNumber: createdFrom.pageNumber ?? 1,
    rotation: normalizeRotation(createdFrom.rotation),
    bboxInRatio: normalizeBbox(createdFrom.bboxInRatio),
    imageSize,
    imageFileName:
      pdfVersion?.image?.fileName ?? record.image?.fileName ?? null,
  };
}

// Opens the source PDF of a base map. The caller destroys the document.
export async function openBaseMapPdfDocument(record) {
  const resource = await resolveDetailResource({
    createdFrom: record.createdFrom,
    projectId: record.projectId,
  });
  const fileRecord = resource ? await db.files.get(resource.fileName) : null;
  if (!fileRecord?.fileArrayBuffer) throw new Error(NO_SOURCE_S);
  // pages extracted before the layers fix: see repairPdfPageLayers
  const pdfBytes = await repairPdfPageLayers(fileRecord.fileArrayBuffer);
  return getDocument({
    data: pdfBytes.slice(0),
    ...PDFJS_DOC_PARAMS,
  }).promise;
}

// « Modifier les vecteurs » of a base map made of a PDF page: rebuilds its
// vector pack from the page with new `filters` (same crop, same image) and
// replaces the old pack file. The indexes of the vectors change: the
// `createdFromVectorId` tags of annotations already painted from them no
// longer prevent painting the same vector again.
// Returns { objectCount } (0: the base map keeps no vector).
export default async function updateBaseMapPdfVectorsService({
  baseMapId,
  filters,
  pdfDocument,
  dispatch,
}) {
  const { record, pageNumber, rotation, bboxInRatio, imageSize } =
    await getBaseMapPdfVectorsSource(baseMapId);
  const createdFrom = record.createdFrom;

  // Legacy rows may lack the dpi: derive it from the reference width.
  let dpi = Number(createdFrom.dpi);
  if (!Number.isFinite(dpi) || dpi <= 0) {
    const page = await pdfDocument.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1, rotation });
    const cropWidth = (bboxInRatio.x2 - bboxInRatio.x1) * viewport.width;
    dpi = (POINTS_PER_INCH * imageSize.width) / cropWidth;
  }

  const pack = await buildPdfPageVectorPack({
    pdfDocument,
    pageNumber,
    rotation,
    filters,
    bboxInRatio,
    dpi,
    imageSize,
    blueprintScale: createdFrom.blueprintScale,
  });
  if (pack?.tooLarge) {
    throw new Error(
      "Trop de vecteurs retenus : resserrez les filtres pour ce fond de plan."
    );
  }

  const oldFileName = record.pdf?.vectors?.fileName ?? null;
  const newFileRecord = pack
    ? {
        fileName: `vectorPack_${nanoid()}_${baseMapId}.kvec`,
        fileMime: "application/octet-stream",
        srcFileName: `${record.name}.kvec`,
        fileArrayBuffer: pack.buffer,
        projectId: record.projectId,
        listingId: record.listingId,
        entityId: baseMapId,
        listingTable: "baseMaps",
      }
    : null;
  const pdf = {
    ...record.pdf,
    layers: pack?.layers ?? [],
    vectors: newFileRecord ? { fileName: newFileRecord.fileName } : null,
    // with no kept vector the pack builder resolves nothing: keep the
    // filters as chosen
    filters: pack?.filters ?? filters,
    objectCount: pack?.objectCount ?? 0,
  };

  await withSystemWrite(() =>
    withoutUndo(() =>
      db.transaction("rw", [db.files, db.baseMaps], async () => {
        if (newFileRecord) await db.files.put(newFileRecord);
        if (oldFileName) await db.files.delete(oldFileName);
        await db.baseMaps.update(baseMapId, { pdf });
      })
    )
  );
  notifyLocalChange();

  dispatch?.(triggerEntitiesTableUpdate("baseMaps"));
  dispatch?.(triggerBaseMapsUpdate());

  return { objectCount: pdf.objectCount };
}
