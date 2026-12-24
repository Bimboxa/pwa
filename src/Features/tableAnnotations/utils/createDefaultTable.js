import { nanoid } from "@reduxjs/toolkit";

import normalizeTable from "./normalizeTable";

// Builds a table from plain column definitions and rows of texts (one array
// of strings per row, in column order).
export function createTable({ columns, rows, ...rest }) {
  const _columns = columns.map((column) => ({ ...column, id: nanoid() }));
  const _rows = rows.map((texts) => {
    const cells = {};
    _columns.forEach((column, index) => {
      if (texts?.[index]) cells[column.id] = texts[index];
    });
    return { id: nanoid(), cells };
  });
  return normalizeTable({ ...rest, columns: _columns, rows: _rows });
}

// The table a new TABLE annotation starts from when its template carries
// none: 3 columns x 3 empty rows.
export default function createDefaultTable() {
  return createTable({
    columns: [
      { label: "Colonne 1" },
      { label: "Colonne 2" },
      { label: "Colonne 3" },
    ],
    rows: [[], [], []],
  });
}

// A fresh copy of a table (a template's one, a copied annotation's one):
// same content, new row / column ids, so two annotations never share ids.
export function cloneTableWithNewIds(rawTable) {
  const table = normalizeTable(rawTable);
  const columnIdMap = new Map(table.columns.map((c) => [c.id, nanoid()]));
  const rowIdMap = new Map(table.rows.map((r) => [r.id, nanoid()]));

  const cellStyles = {};
  for (const [key, cellStyle] of Object.entries(table.cellStyles)) {
    const [rowId, columnId] = key.split("|");
    cellStyles[`${rowIdMap.get(rowId)}|${columnIdMap.get(columnId)}`] = {
      ...cellStyle,
    };
  }

  return {
    ...table,
    header: { ...table.header },
    style: { ...table.style },
    columns: table.columns.map((c) => ({ ...c, id: columnIdMap.get(c.id) })),
    rows: table.rows.map((r) => ({
      id: rowIdMap.get(r.id),
      cells: Object.fromEntries(
        Object.entries(r.cells).map(([columnId, text]) => [
          columnIdMap.get(columnId),
          text,
        ])
      ),
    })),
    cellStyles,
  };
}
