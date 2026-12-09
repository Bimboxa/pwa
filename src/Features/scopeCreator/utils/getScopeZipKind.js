import { readProjectExportManifest } from "Features/projects/utils/projectExportFormat";

export const SCOPE_ZIP_KIND_KRTO = "KRTO";
export const SCOPE_ZIP_KIND_PROMPT_IA = "PROMPT_IA";
export const SCOPE_ZIP_KIND_PROJECT_EXPORT = "PROJECT_EXPORT";

// Routes a zip dropped in the « Depuis un zip » creation recap. `zip` is the
// opened JSZip archive.
// - a project export carries a manifest.json (and a project_data.json too):
//   tested first, it is not a Krto;
// - a Krto zip (« Télécharger le zip » of a Krto, createKrtoZip) has
//   project_data.json at its root — where loadKrtoZip reads it;
// - anything else goes to the AI chat reader (projet.json), which reports
//   its own errors.
export default async function getScopeZipKind(zip) {
  if (await readProjectExportManifest(zip)) {
    return SCOPE_ZIP_KIND_PROJECT_EXPORT;
  }
  if (zip?.file("project_data.json")) return SCOPE_ZIP_KIND_KRTO;
  return SCOPE_ZIP_KIND_PROMPT_IA;
}
