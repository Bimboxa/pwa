import collectFileNamesInObject from "./collectFileNamesInObject.js";

/**
 * Duplicate-into-project import: base maps are project-level, so a Krto zip
 * loaded back into the project it comes from would re-create every base map
 * next to its original. This drops from the parsed dexie export the base maps
 * that are already live in the target project, so the new scope points at the
 * existing ones.
 *
 * Works by REMOVING rows before remapDexieExportIds runs: an id that is not
 * a row of the export gets no new id, and every reference to it (baseMapId,
 * listingId, nested fileName…) is left as is — i.e. it keeps pointing at the
 * local record.
 *
 * Dropped for each reused base map: its row, ALL its versions (the local base
 * map is the reference — importing the zip's versions next to the local ones
 * could leave it with two active versions), and the file rows only they
 * reference. Its listing row is dropped too when that listing is live in the
 * target project.
 *
 * Pure: the caller reads the local rows. Mutates `jsonData.data.data[].rows`.
 *
 * @param {object} jsonData - parsed dexie export
 * @param {object} opts
 * @param {string} opts.targetProjectId
 * @param {Array<object|undefined>} opts.localBaseMaps - local rows for the zip's base map ids
 * @param {Array<object|undefined>} opts.localListings - local rows for the zip's listing ids
 * @returns {{ reusedBaseMapIds: string[], reusedListingIds: string[], droppedFileNames: string[] }}
 */
export default function pickReusableBaseMaps(
  jsonData,
  { targetProjectId, localBaseMaps = [], localListings = [] } = {}
) {
  const empty = {
    reusedBaseMapIds: [],
    reusedListingIds: [],
    droppedFileNames: [],
  };
  const tables = jsonData?.data?.data;
  if (!Array.isArray(tables) || !targetProjectId) return empty;

  const isLiveInTarget = (row) =>
    Boolean(row) && !row.deletedAt && row.projectId === targetProjectId;

  const getTable = (name) => tables.find((t) => t.tableName === name);
  const baseMapsTable = getTable("baseMaps");
  if (!baseMapsTable?.rows?.length) return empty;

  const reusableBaseMapIds = new Set(
    localBaseMaps.filter(isLiveInTarget).map((row) => row.id)
  );
  const liveListingIds = new Set(
    localListings.filter(isLiveInTarget).map((row) => row.id)
  );

  const droppedRows = [];
  const reusedBaseMapIds = [];
  const reusedListingIds = new Set();

  baseMapsTable.rows = baseMapsTable.rows.filter((row) => {
    if (!row?.id || !reusableBaseMapIds.has(row.id)) return true;
    droppedRows.push(row);
    reusedBaseMapIds.push(row.id);
    if (row.listingId && liveListingIds.has(row.listingId)) {
      reusedListingIds.add(row.listingId);
    }
    return false;
  });
  if (reusedBaseMapIds.length === 0) return empty;

  const reusedBaseMapIdSet = new Set(reusedBaseMapIds);

  const versionsTable = getTable("baseMapVersions");
  if (versionsTable?.rows) {
    versionsTable.rows = versionsTable.rows.filter((row) => {
      if (!row || !reusedBaseMapIdSet.has(row.baseMapId)) return true;
      droppedRows.push(row);
      return false;
    });
  }

  const listingsTable = getTable("listings");
  if (listingsTable?.rows) {
    listingsTable.rows = listingsTable.rows.filter(
      (row) => !row?.id || !reusedListingIds.has(row.id)
    );
  }

  // Files only the dropped rows reference: a file a kept row still points at
  // (a shared image) must ship, or the copy would reference nothing.
  const droppedRefs = collectFileNamesInObject(droppedRows);
  const keptRefs = new Set();
  for (const t of tables) {
    if (t.tableName === "files" || !t.rows) continue;
    collectFileNamesInObject(t.rows, keptRefs);
  }
  const droppedFileNames = [...droppedRefs].filter(
    (fileName) => !keptRefs.has(fileName)
  );
  const droppedFileNameSet = new Set(droppedFileNames);

  const filesTable = getTable("files");
  if (filesTable?.rows && droppedFileNameSet.size > 0) {
    filesTable.rows = filesTable.rows.filter(
      (row) => !droppedFileNameSet.has(row?.fileName)
    );
  }

  return {
    reusedBaseMapIds,
    reusedListingIds: [...reusedListingIds],
    droppedFileNames,
  };
}
