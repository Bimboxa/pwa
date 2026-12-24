import normalizeTable from "Features/tableAnnotations/utils/normalizeTable";
import { removeRow } from "Features/tableAnnotations/utils/tableEditOps";

// Removes the rows `rowIds` of a nomenclature, with their entries of
// `nomenclature.items`. A table keeps at least one row: the last one is
// emptied instead of removed (and is reused by the next item).
//
//   → { table, nomenclature }, or null when nothing changes
//
// Pure: node-testable.
export default function removeNomenclatureRows({
  table: rawTable,
  nomenclature,
  rowIds,
}) {
  const removed = new Set(rowIds);
  let table = normalizeTable(rawTable);
  let changed = false;

  for (const rowId of removed) {
    if (!table.rows.some((row) => row.id === rowId)) continue;
    changed = true;
    if (table.rows.length > 1) {
      table = removeRow(table, rowId);
    } else {
      const cellStyles = Object.fromEntries(
        Object.entries(table.cellStyles).filter(
          ([key]) => key.split("|")[0] !== rowId
        )
      );
      table = {
        ...table,
        rows: table.rows.map((row) => ({ ...row, cells: {} })),
        cellStyles,
      };
    }
  }

  const before = nomenclature?.items ?? [];
  const items = before.filter((item) => !removed.has(item?.rowId));
  if (items.length !== before.length) changed = true;

  return changed ? { table, nomenclature: { ...nomenclature, items } } : null;
}
