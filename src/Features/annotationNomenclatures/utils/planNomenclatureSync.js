import normalizeTable from "Features/tableAnnotations/utils/normalizeTable";
import { setCellText } from "Features/tableAnnotations/utils/tableEditOps";

import { getNomenclatureColumnIds } from "./nomenclatureTable";

// Designation of the rows of a nomenclature, kept in line with their source:
// the label of the annotation template (`T:` key) or of the annotation
// itself (`A:` key).
//
// `labelsByKey`: Map key → current label of the source (a key without entry
// = source unknown / gone: its row is left alone).
//
// Each entry of `nomenclature.items` remembers the label last written
// (`label`): the cell is rewritten only when the SOURCE changed since, so a
// designation retyped in the table holds until the template is renamed.
//
//   → { table, nomenclature } to write, or null when everything is in line
//
// Pure: node-testable.
export default function planNomenclatureSync({
  table: rawTable,
  nomenclature,
  labelsByKey,
}) {
  let table = normalizeTable(rawTable);
  const { labelColumnId } = getNomenclatureColumnIds(table);
  const rowIds = new Set(table.rows.map((row) => row.id));

  let changed = false;
  const items = (nomenclature?.items ?? []).map((item) => {
    if (!item?.key || !rowIds.has(item.rowId)) return item;
    if (!labelsByKey.has(item.key)) return item;
    const label = labelsByKey.get(item.key) ?? "";
    if (item.label === label) return item;
    changed = true;
    if (labelColumnId) {
      table = setCellText(table, item.rowId, labelColumnId, label);
    }
    return { ...item, label };
  });

  return changed ? { table, nomenclature: { ...nomenclature, items } } : null;
}
