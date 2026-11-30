import JSZip from "jszip";

import downloadBlob from "Features/files/utils/downloadBlob";
import { slugify } from "Features/promptIa/services/buildPromptIaZip";

import projectBody from "Features/promptIaProject/docs/PROMPT_IA_PROJECT_INSTRUCTIONS.md?raw";
import scopeDeltas from "Features/promptIaProject/docs/PROMPT_IA_SCOPE_INSTRUCTIONS.md?raw";

import { addAttachment } from "./buildPromptIaScopeExportZip";

import buildPromptIaEmptyScopeInstructions, {
  buildPromptIaEmptyScopeContext,
} from "../utils/buildPromptIaEmptyScopeInstructions";

const INSTRUCTIONS_FILE = "INSTRUCTIONS.md";
const CONTEXT_FILE = "contexte.json";

/**
 * Builds and downloads the « Prompt IA » zip of an EMPTY Krto, every entry
 * at the ROOT of the zip: INSTRUCTIONS.md, contexte.json and the files the
 * user dropped (plans, DPGF…). The model answers with a zip — `projet.json`
 * + the PDFs of the base maps it creates.
 *
 * @param {Object} params
 * @param {{id: string, name?: string, clientRef?: string}} params.project
 * @param {string} params.scopeName
 * @param {string} [params.description]
 * @param {Array<{path: string, file: File}>} [params.entries] - plans and
 *   documents
 * @param {{annotations: boolean, businessObjectListingTypes: string[], issues: boolean}} params.requested
 * @param {boolean} [params.download]
 * @returns {Promise<{fileName: string, sizeBytes: number, files: string[],
 *   warnings: string[], blob: Blob}>}
 */
export default async function buildPromptIaEmptyScopeZip({
  project,
  scopeName,
  description = "",
  entries = [],
  requested,
  download = true,
}) {
  const zip = new JSZip();
  const taken = new Set([
    INSTRUCTIONS_FILE.toLowerCase(),
    CONTEXT_FILE.toLowerCase(),
  ]);
  const warnings = [];

  const files = [];
  for (const entry of entries) {
    const described = await addAttachment({ zip, entry, taken, warnings });
    files.push({
      path: described.file,
      mime: described.mime,
      byteSize: described.byteSize,
      ...(described.pageCount
        ? { pageCount: described.pageCount, pages: described.pages ?? [] }
        : {}),
      ...(described.csvs?.length ? { csvs: described.csvs } : {}),
    });
  }

  const context = buildPromptIaEmptyScopeContext({
    project,
    scopeName,
    description,
    files,
    requested,
  });
  zip.file(
    INSTRUCTIONS_FILE,
    buildPromptIaEmptyScopeInstructions({ context, scopeDeltas, projectBody })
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
