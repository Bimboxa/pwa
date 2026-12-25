import getScopeWording from "Features/scopes/utils/getScopeWording";
import parseDexieExportBlob from "Features/krtoFile/utils/parseDexieExportBlob";
import getKrtoExportSummary from "Features/krtoFile/utils/getKrtoExportSummary";

// Reads a Krto zip (createKrtoZip) WITHOUT importing it: the summary the
// « Depuis un zip » creation recap shows. `zip` is the opened JSZip archive.
//
// @returns {Promise<{ok: true, summary: object} | {ok: false, error: string}>}
export default async function readKrtoZipSummary(zip) {
  const entry = zip?.file("project_data.json");
  if (!entry) return { ok: false, error: "project_data.json introuvable." };

  let jsonData;
  try {
    jsonData = await parseDexieExportBlob(await entry.async("blob"));
  } catch (e) {
    return {
      ok: false,
      error: `project_data.json illisible : ${e?.message ?? String(e)}`,
    };
  }

  const summary = getKrtoExportSummary(jsonData);
  if (!summary.scope) {
    return {
      ok: false,
      error: `Ce zip ne contient pas ${getScopeWording().a}.`,
    };
  }
  return { ok: true, summary };
}
