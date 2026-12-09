import { useState } from "react";

import JSZip from "jszip";

import readKrtoZipSummary from "Features/krtoFile/services/readKrtoZipSummary";
import readPromptIaProjectOutputZip from "Features/promptIaProject/services/readPromptIaProjectOutputZip";

import getScopeZipKind, {
  SCOPE_ZIP_KIND_KRTO,
  SCOPE_ZIP_KIND_PROJECT_EXPORT,
  SCOPE_ZIP_KIND_PROMPT_IA,
} from "../utils/getScopeZipKind";

// The zip dropped in the « Depuis un zip » creation recap, read and
// validated — nothing is imported here. `output` is either
// - { kind: "KRTO", file, summary }: the zip of an existing Krto
//   (readKrtoZipSummary), loaded at creation by loadKrtoZip;
// - { kind: "PROMPT_IA", ...read }: the zip given back by an AI chat
//   (readPromptIaProjectOutputZip).
export default function useScopeZipOutput() {
  // state

  const [reading, setReading] = useState(false);
  const [output, setOutput] = useState(null);
  const [fileName, setFileName] = useState(null);
  const [error, setError] = useState(null);

  // handlers

  async function loadZip(file) {
    if (!file) return;
    setReading(true);
    setError(null);
    setOutput(null);
    setFileName(file.name);
    try {
      const zip = await JSZip.loadAsync(file);
      const kind = await getScopeZipKind(zip);

      if (kind === SCOPE_ZIP_KIND_PROJECT_EXPORT) {
        setError(
          "Ce zip est un export de projet : chargez-le depuis le tableau de bord."
        );
        return;
      }

      if (kind === SCOPE_ZIP_KIND_KRTO) {
        const read = await readKrtoZipSummary(zip);
        if (!read.ok) {
          setError(read.error);
          return;
        }
        setOutput({ kind, file, summary: read.summary });
        return;
      }

      const read = await readPromptIaProjectOutputZip(file);
      if (!read.ok) {
        setError(read.error);
        return;
      }
      setOutput({ ...read, kind: SCOPE_ZIP_KIND_PROMPT_IA });
    } catch (e) {
      console.error("[scopeCreator] zip failed", e);
      setError(`Zip illisible : ${e?.message ?? String(e)}`);
    } finally {
      setReading(false);
    }
  }

  return { reading, output, fileName, error, loadZip };
}
