import { createTable } from "Features/tableAnnotations/utils/createDefaultTable";
import normalizeTable from "Features/tableAnnotations/utils/normalizeTable";
import {
  addRow,
  setCellText,
} from "Features/tableAnnotations/utils/tableEditOps";

import {
  NOMENCLATURE_LABEL_COLUMN_INDEX,
  NOMENCLATURE_NUMBER_COLUMN_INDEX,
} from "../constants/nomenclatureConstants";

// Pure operations on the table of a nomenclature (node-testable).

// The table a new nomenclature starts from: item number + designation, one
// empty row (filled by the first item).
export function createNomenclatureTable() {
  return createTable({
    columns: [
      { label: "REP.", width: 46, align: "CENTER", bold: true },
      { label: "DESIGNATION", width: 210, align: "LEFT" },
    ],
    rows: [[]],
    style: { fontSize: 6.5, verticalAlign: "MIDDLE" },
    header: { fontSize: 9, align: "CENTER" },
  });
}

export function getNomenclatureColumnIds(table) {
  return {
    numberColumnId: table.columns[NOMENCLATURE_NUMBER_COLUMN_INDEX]?.id ?? null,
    labelColumnId: table.columns[NOMENCLATURE_LABEL_COLUMN_INDEX]?.id ?? null,
  };
}

// Entries of `nomenclature.items` whose row still exists.
function getLiveItems(table, nomenclature) {
  const rowIds = new Set(table.rows.map((row) => row.id));
  return (nomenclature?.items ?? []).filter(
    (item) => item?.rowId && item.key && rowIds.has(item.rowId)
  );
}

// Number (text of the first column) of a row, "" when the row is gone.
export function getNomenclatureRowNumber(rawTable, rowId) {
  const table = normalizeTable(rawTable);
  const { numberColumnId } = getNomenclatureColumnIds(table);
  const row = table.rows.find((r) => r.id === rowId);
  return row && numberColumnId ? (row.cells[numberColumnId] ?? "") : "";
}

// Next free number: the highest integer of the first column + 1.
function getNextNumber(table, numberColumnId) {
  let max = 0;
  for (const row of table.rows) {
    const n = parseInt(row.cells[numberColumnId], 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return String(max + 1);
}

// Row of the nomenclature describing `key`, created when missing.
//
//   → { table, nomenclature, rowId, number, created }
//
// An existing row keeps its texts (the user may have edited them). A new
// entry takes the first row that is still blank and unused, else a row is
// appended; it gets the next number and `designation`.
export function resolveNomenclatureRow({
  table: rawTable,
  nomenclature,
  key,
  designation = "",
}) {
  let table = normalizeTable(rawTable);
  const { numberColumnId, labelColumnId } = getNomenclatureColumnIds(table);
  const items = getLiveItems(table, nomenclature);

  const existing = items.find((item) => item.key === key);
  if (existing) {
    return {
      table,
      nomenclature: { ...nomenclature, items },
      rowId: existing.rowId,
      number: getNomenclatureRowNumber(table, existing.rowId),
      created: false,
    };
  }

  const usedRowIds = new Set(items.map((item) => item.rowId));
  const number = getNextNumber(table, numberColumnId);
  let row = table.rows.find(
    (r) => !usedRowIds.has(r.id) && Object.keys(r.cells).length === 0
  );
  if (!row) {
    const before = new Set(table.rows.map((r) => r.id));
    table = addRow(table, table.rows.length);
    row = table.rows.find((r) => !before.has(r.id));
    // the table is full: no row for this entry
    if (!row) return null;
  }
  if (numberColumnId) table = setCellText(table, row.id, numberColumnId, number);
  if (labelColumnId && designation) {
    table = setCellText(table, row.id, labelColumnId, designation);
  }

  return {
    table,
    nomenclature: {
      ...nomenclature,
      // `label`: the designation written, compared to the source by the
      // sync (planNomenclatureSync)
      items: [...items, { rowId: row.id, key, label: designation }],
    },
    rowId: row.id,
    number,
    created: true,
  };
}
