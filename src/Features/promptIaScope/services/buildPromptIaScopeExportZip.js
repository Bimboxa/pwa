import JSZip from "jszip";

import downloadBlob from "Features/files/utils/downloadBlob";
import extractPdfPage from "Features/pdf/utils/extractPdfPage";
import { buildBaseMapSnapshotBlob } from "Features/assistantRelay/services/buildBaseMapSnapshotImage";
import { buildWorkbookCsvs } from "Features/businessObjects/services/buildPromptIaBusinessObjectsZip";
import {
  attachmentEntryName,
  PLAN_IMAGE_LONG_EDGE,
  slugify,
} from "Features/promptIa/services/buildPromptIaZip";
import loadSourcePdf from "Features/promptIa/services/loadSourcePdf";
import readPdfPageFrame, {
  readPdfPageFrames,
} from "Features/promptIa/services/readPdfPageFrame";

import projectBody from "Features/promptIaProject/docs/PROMPT_IA_PROJECT_INSTRUCTIONS.md?raw";
import scopeBody from "../docs/PROMPT_IA_EXISTING_SCOPE_INSTRUCTIONS.md?raw";

import buildBaseMapZoomTiles from "./buildBaseMapZoomTiles";
import getPromptIaBaseMapGeometriesService from "./getPromptIaBaseMapGeometriesService";
import getPromptIaExistingAnnotationsService, {
  MAX_EXISTING_ANNOTATIONS,
} from "./getPromptIaExistingAnnotationsService";

import buildPromptIaScopeContext from "../utils/buildPromptIaScopeContext";
import buildPromptIaScopeInstructions from "../utils/buildPromptIaScopeInstructions";

const INSTRUCTIONS_FILE = "INSTRUCTIONS.md";
const CONTEXT_FILE = "contexte.json";

// Already-compressed formats are stored as-is.
const STORED_FILE_REGEX = /\.(xlsx|docx|pptx|pdf|png|jpe?g|webp|zip)$/i;

// the accents survive a spreadsheet opening
const BOM = String.fromCharCode(0xfeff);

const pad2 = (n) => String(n).padStart(2, "0");

const errorMessage = (e) => e?.message ?? String(e);

// PNG of the base map + its source PDF page alone, both at the root of the
// zip. The PDF is optional: a base map that does not come from a PDF, or
// whose PDF is not downloaded, goes with its picture only. With `withZooms`,
// the zoom tiles of the picture follow, at the root too.
async function addBaseMap({
  zip,
  baseMap,
  index,
  folder,
  projectId,
  taken,
  withZooms,
}) {
  const stem = `plan-${pad2(index + 1)}-${slugify(baseMap.name)}`;
  const picture = await buildBaseMapSnapshotBlob({
    baseMap,
    mime: "image/png",
    maxLongEdge: PLAN_IMAGE_LONG_EDGE,
  });
  const imageFile = attachmentEntryName(`${stem}.png`, taken);
  zip.file(imageFile, picture.blob, { compression: "STORE" });

  const zooms = [];
  let zoomsReason = null;
  if (withZooms) {
    try {
      for (const tile of await buildBaseMapZoomTiles({ baseMap })) {
        const file = attachmentEntryName(`${stem}-zoom-${tile.key}.png`, taken);
        zip.file(file, tile.blob, { compression: "STORE" });
        zooms.push({
          file,
          row: tile.row,
          col: tile.col,
          width: tile.width,
          height: tile.height,
          frame: tile.frame,
        });
      }
    } catch (e) {
      console.warn("[promptIaScope] zoom tiles failed", baseMap?.name, e);
      zoomsReason = errorMessage(e);
    }
  }

  let source = null;
  let pdfReason = null;
  const pdf = await loadSourcePdf({ baseMap, projectId });
  if (pdf.file) {
    try {
      let pageNumber = pdf.frame.pageNumber;
      let planPdf = pdf.file;
      try {
        // the source page ALONE: the other pages are not this base map
        planPdf = await extractPdfPage(pdf.file, pdf.frame.pageNumber);
        pageNumber = 1;
      } catch (e) {
        console.warn("[promptIaScope] single page extraction failed", e);
      }
      const page = await readPdfPageFrame(planPdf, pageNumber);
      const pdfFile = attachmentEntryName(`${stem}.pdf`, taken);
      zip.file(pdfFile, planPdf, { compression: "STORE" });
      source = {
        file: pdfFile,
        pageNumber,
        sourcePageNumber: pdf.frame.pageNumber,
        rotation: pdf.frame.rotation,
        bboxInRatio: pdf.frame.bboxInRatio,
        page: { view: page.view, rotate: page.rotate },
      };
    } catch (e) {
      pdfReason = errorMessage(e);
    }
  } else {
    pdfReason = pdf.reason;
  }

  const refSize = baseMap.getImageSize?.() ?? baseMap.image?.imageSize ?? null;
  return {
    described: {
      id: baseMap.id,
      name: baseMap.name ?? null,
      folder,
      image: { file: imageFile, width: picture.width, height: picture.height },
      refSize,
      meterByPx: baseMap.getMeterByPx?.() ?? baseMap.meterByPx ?? null,
      source,
      zooms,
    },
    pdfReason,
    zoomsReason,
  };
}

// A user file at the root of the zip, plus one CSV per sheet of a workbook
// (a model that cannot open the .xlsx still reads the rows).
export async function addAttachment({ zip, entry, taken, warnings }) {
  const { file } = entry;
  const name = attachmentEntryName(entry.path, taken);
  zip.file(name, file, {
    compression: STORED_FILE_REGEX.test(name) ? "STORE" : "DEFLATE",
  });
  const described = {
    name: entry.path,
    file: name,
    mime: file.type || null,
    byteSize: file.size ?? null,
  };

  if (/\.pdf$/i.test(name)) {
    try {
      const frames = await readPdfPageFrames(file);
      described.pageCount = frames.pageCount;
      described.pages = frames.pages;
    } catch (e) {
      // still in the zip: the model may read it its own way
      console.warn("[promptIaScope] unreadable pdf", entry.path, e);
      warnings.push(`PDF illisible, joint tel quel : ${entry.path}`);
    }
  }

  if (/\.xlsx$/i.test(name)) {
    try {
      const stem = name.replace(/\.xlsx$/i, "");
      described.csvs = [];
      for (const { sheetName, lines } of await buildWorkbookCsvs(file)) {
        const csvFile = attachmentEntryName(
          `${stem}__${slugify(sheetName)}.csv`,
          taken
        );
        zip.file(csvFile, `${BOM}${lines.join("\n")}\n`);
        described.csvs.push({
          file: csvFile,
          sheetName,
          rowCount: lines.length,
        });
      }
    } catch (e) {
      warnings.push(
        `Export CSV de « ${entry.path} » impossible (${errorMessage(e)}) : le fichier d'origine est joint tel quel.`
      );
    }
  }
  return described;
}

/**
 * Builds and downloads the « Prompt IA » zip of an EXISTING Krto, every entry
 * at the ROOT of the zip (no folder): INSTRUCTIONS.md, contexte.json, one PNG
 * (+ its source PDF page when available, + its zoom tiles) per base map, and the user's
 * attachments (DPGF…).
 *
 * @param {Object} params
 * @param {{id: string, name?: string, clientRef?: string}} params.project
 * @param {string} params.scopeName
 * @param {string} [params.description]
 * @param {Array<{path: string, file: File}>} [params.entries] - attachments
 * @param {Array<Object>} params.baseMaps - BaseMap instances, in order
 * @param {Object} [params.folderNameByListingId] - base map folder names
 * @param {Array<{id: string, name: string, templates: Object[]}>} [params.existingListings]
 *   annotation listings of the Krto; their annotations on the sent base maps
 *   are read here and joined (what is drawn already, to continue)
 * @param {{annotations: boolean, businessObjectListingTypes: string[], issues: boolean}} params.requested
 * @param {"zip"|"json"} [params.format] - how the model must answer
 * @param {boolean} [params.zooms] - add the zoom tiles of each base map
 * @param {boolean} [params.download]
 * @returns {Promise<{fileName: string, sizeBytes: number, files: string[],
 *   warnings: string[], blob: Blob}>}
 */
export default async function buildPromptIaScopeExportZip({
  project,
  scopeName,
  description = "",
  entries = [],
  baseMaps = [],
  folderNameByListingId = {},
  existingListings = [],
  requested,
  format = "zip",
  zooms = true,
  download = true,
}) {
  const zip = new JSZip();
  const taken = new Set([
    INSTRUCTIONS_FILE.toLowerCase(),
    CONTEXT_FILE.toLowerCase(),
  ]);
  const warnings = [];

  const describedBaseMaps = [];
  const withoutPdf = [];
  const withoutZooms = [];
  for (const [index, baseMap] of baseMaps.entries()) {
    try {
      const { described, pdfReason, zoomsReason } = await addBaseMap({
        zip,
        baseMap,
        index,
        folder: folderNameByListingId[baseMap.listingId] ?? null,
        projectId: project?.id,
        taken,
        withZooms: zooms,
      });
      describedBaseMaps.push(described);
      if (zoomsReason) withoutZooms.push(baseMap.name ?? described.image.file);
      if (pdfReason) withoutPdf.push(baseMap.name ?? described.image.file);
    } catch (e) {
      console.error("[promptIaScope] base map failed", baseMap?.name, e);
      warnings.push(
        `Fond de plan « ${baseMap?.name ?? "?"} » non joint : ${errorMessage(e)}`
      );
    }
  }
  if (withoutPdf.length)
    warnings.push(`Sans PDF source (image seule) : ${withoutPdf.join(", ")}.`);

  if (withoutZooms.length)
    warnings.push(`Zooms non générés : ${withoutZooms.join(", ")}.`);

  const attachments = [];
  for (const entry of entries)
    attachments.push(await addAttachment({ zip, entry, taken, warnings }));

  // where the base maps sit in space (plans / elevations, offset zones)
  let geometryByBaseMapId = {};
  try {
    geometryByBaseMapId = await getPromptIaBaseMapGeometriesService({
      baseMaps,
    });
  } catch (e) {
    warnings.push(
      `Géométrie des fonds de plan non jointe : ${errorMessage(e)}`
    );
  }
  const placedBaseMaps = describedBaseMaps.map((described) => ({
    ...described,
    geometry: geometryByBaseMapId[described.id] ?? null,
  }));

  // what is drawn already in the listings, on the base maps sent
  let existing = {
    annotationsByListingId: {},
    totalByListingId: {},
    truncated: false,
  };
  try {
    existing = await getPromptIaExistingAnnotationsService({
      listings: existingListings,
      baseMapIds: describedBaseMaps.map((described) => described.id),
    });
  } catch (e) {
    warnings.push(`Annotations existantes non jointes : ${errorMessage(e)}`);
  }
  if (existing.truncated)
    warnings.push(
      `Annotations existantes limitées aux ${MAX_EXISTING_ANNOTATIONS} premières.`
    );
  const listingsWithAnnotations = existingListings.map((listing) => ({
    ...listing,
    annotations: existing.annotationsByListingId[listing.id] ?? [],
    annotationsTotal: existing.totalByListingId[listing.id] ?? 0,
  }));

  const context = buildPromptIaScopeContext({
    project,
    scopeName,
    description,
    requested,
    format,
    baseMaps: placedBaseMaps,
    existingListings: listingsWithAnnotations,
    attachments,
  });
  zip.file(
    INSTRUCTIONS_FILE,
    buildPromptIaScopeInstructions({ context, scopeBody, projectBody })
  );
  zip.file(CONTEXT_FILE, JSON.stringify(context, null, 2));

  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
    streamFiles: true,
  });
  const fileName = `prompt-ia-${slugify(scopeName)}.zip`;
  if (download) downloadBlob(blob, fileName);

  return {
    fileName,
    sizeBytes: blob.size,
    files: Object.keys(zip.files),
    warnings,
    blob,
  };
}
