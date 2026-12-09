/**
 * Read-only summary of a parsed Krto dexie export (`project_data.json` of a
 * Krto zip — see createKrtoZip): what the « Depuis un zip » creation recap
 * shows before anything is imported. Pure.
 *
 * `libraries` has the shape of the recap's templates preview:
 * one entry per listing that carries annotation templates.
 *
 * @returns {{
 *   scope: { id: string, name: string, configurationKey: (string|null) } | null,
 *   projectName: (string|null),
 *   counts: { baseMaps: number, listings: number, templates: number, annotations: number },
 *   linkedListingsCount: number,
 *   libraries: Array<{ key: string, name: string, templates: object[] }>,
 * }}
 */
export default function getKrtoExportSummary(jsonData) {
  const tables = jsonData?.data?.data ?? [];
  const liveRows = (tableName) =>
    (tables.find((t) => t.tableName === tableName)?.rows ?? []).filter(
      (row) => row && !row.deletedAt
    );

  const scopeRow = liveRows("scopes")[0] ?? null;
  const projectRow = liveRows("projects")[0] ?? null;

  const templatesByListingId = new Map();
  const templates = liveRows("annotationTemplates");
  for (const template of templates) {
    if (!template.listingId) continue;
    if (!templatesByListingId.has(template.listingId)) {
      templatesByListingId.set(template.listingId, []);
    }
    templatesByListingId.get(template.listingId).push(template);
  }

  const scopeListings = scopeRow
    ? liveRows("listings").filter((l) => l.scopeId === scopeRow.id)
    : [];
  const libraries = scopeListings
    .filter((l) => templatesByListingId.has(l.id))
    .map((l) => ({
      key: l.id,
      name: l.name ?? "",
      templates: templatesByListingId.get(l.id),
    }));

  return {
    scope: scopeRow
      ? {
          id: scopeRow.id,
          name: scopeRow.name ?? "",
          configurationKey:
            scopeRow.configurationKey ?? scopeRow.presetScopeKey ?? null,
        }
      : null,
    projectName: projectRow?.name ?? null,
    counts: {
      baseMaps: liveRows("baseMaps").length,
      listings: scopeListings.length,
      templates: templates.length,
      annotations: liveRows("annotations").length,
    },
    linkedListingsCount: liveRows("relsScopeListing").length,
    libraries,
  };
}
