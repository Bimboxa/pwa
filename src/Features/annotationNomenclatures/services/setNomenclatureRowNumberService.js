import db from "App/db/db";

import normalizeTable from "Features/tableAnnotations/utils/normalizeTable";
import { setCellText } from "Features/tableAnnotations/utils/tableEditOps";

import { isNomenclatureTable } from "../utils/nomenclaturePredicates";
import { getNomenclatureColumnIds } from "../utils/nomenclatureTable";

// Number of an item, edited from the item: written in its row of the
// nomenclature — the table stays the only place the number lives, every
// item of the row follows.
//   → true when the table was written
export default async function setNomenclatureRowNumberService({
  nomenclatureId,
  rowId,
  number,
}) {
  const row = await db.annotations.get(nomenclatureId);
  if (!isNomenclatureTable(row) || row.deletedAt) return false;

  const table = normalizeTable(row.table);
  const { numberColumnId } = getNomenclatureColumnIds(table);
  if (!numberColumnId || !table.rows.some((r) => r.id === rowId)) return false;

  await db.annotations.update(row.id, {
    table: setCellText(table, rowId, numberColumnId, String(number ?? "").trim()),
  });
  return true;
}
