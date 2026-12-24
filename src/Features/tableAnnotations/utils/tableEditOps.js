import { nanoid } from "@reduxjs/toolkit";

import {
  TABLE_DEFAULT_COLUMN,
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
  getTableCellKey,
} from "../constants/tableConstants";

// Pure edit operations on a NORMALIZED table (normalizeTable). Each one
// returns a new table and never mutates its input.

const clampIndex = (index, length) =>
  Math.min(length, Math.max(0, index ?? length));

function moveItem(items, fromIndex, delta) {
  const toIndex = fromIndex + delta;
  if (fromIndex < 0 || toIndex < 0 || toIndex >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

// --- cells ---

export function setCellText(table, rowId, columnId, text) {
  return {
    ...table,
    rows: table.rows.map((row) => {
      if (row.id !== rowId) return row;
      const cells = { ...row.cells };
      if (text) cells[columnId] = text;
      else delete cells[columnId];
      return { ...row, cells };
    }),
  };
}

// `patch` values set to undefined / null remove the key (back to the column
// and table style).
export function patchCellStyle(table, rowId, columnId, patch) {
  const key = getTableCellKey(rowId, columnId);
  const cellStyle = { ...(table.cellStyles[key] ?? {}) };
  for (const [field, value] of Object.entries(patch)) {
    if (value === undefined || value === null) delete cellStyle[field];
    else cellStyle[field] = value;
  }
  const cellStyles = { ...table.cellStyles };
  if (Object.keys(cellStyle).length === 0) delete cellStyles[key];
  else cellStyles[key] = cellStyle;
  return { ...table, cellStyles };
}

// --- columns ---

export function patchColumn(table, columnId, patch) {
  return {
    ...table,
    columns: table.columns.map((column) =>
      column.id === columnId ? { ...column, ...patch } : column
    ),
  };
}

export function addColumn(table, index, column) {
  if (table.columns.length >= TABLE_MAX_COLUMNS) return table;
  const columns = [...table.columns];
  columns.splice(clampIndex(index, columns.length), 0, {
    ...TABLE_DEFAULT_COLUMN,
    ...column,
    id: nanoid(),
  });
  return { ...table, columns };
}

export function removeColumn(table, columnId) {
  if (table.columns.length <= 1) return table;
  const cellStyles = Object.fromEntries(
    Object.entries(table.cellStyles).filter(
      ([key]) => key.split("|")[1] !== columnId
    )
  );
  return {
    ...table,
    columns: table.columns.filter((column) => column.id !== columnId),
    rows: table.rows.map((row) => {
      if (!(columnId in row.cells)) return row;
      const cells = { ...row.cells };
      delete cells[columnId];
      return { ...row, cells };
    }),
    cellStyles,
  };
}

export function moveColumn(table, columnId, delta) {
  const index = table.columns.findIndex((column) => column.id === columnId);
  return { ...table, columns: moveItem(table.columns, index, delta) };
}

// --- rows ---

export function addRow(table, index) {
  if (table.rows.length >= TABLE_MAX_ROWS) return table;
  const rows = [...table.rows];
  rows.splice(clampIndex(index, rows.length), 0, { id: nanoid(), cells: {} });
  return { ...table, rows };
}

export function removeRow(table, rowId) {
  if (table.rows.length <= 1) return table;
  const cellStyles = Object.fromEntries(
    Object.entries(table.cellStyles).filter(
      ([key]) => key.split("|")[0] !== rowId
    )
  );
  return {
    ...table,
    rows: table.rows.filter((row) => row.id !== rowId),
    cellStyles,
  };
}

export function moveRow(table, rowId, delta) {
  const index = table.rows.findIndex((row) => row.id === rowId);
  return { ...table, rows: moveItem(table.rows, index, delta) };
}

// --- table / header style ---

export function patchStyle(table, patch) {
  return { ...table, style: { ...table.style, ...patch } };
}

export function patchHeader(table, patch) {
  return { ...table, header: { ...table.header, ...patch } };
}

export function setHasHeader(table, hasHeader) {
  return { ...table, hasHeader: Boolean(hasHeader) };
}

// --- paste ---

// Writes a grid of texts (parseClipboardTable) from the cell at
// (rowIndex, columnIndex), adding the rows and columns it needs.
// rowIndex -1 = the header line: the first pasted line then fills the column
// titles and the next ones the rows from the top.
// `styleGrid` (optional, parallel to `grid`): the formatting of each pasted
// cell ({ bold, italic, align, textColor, fillColor }), written as the cell
// style — only what differs from the column and the table, so a later
// change of the column still applies to the cells that did not override it.
export function pasteGrid(table, rowIndex, columnIndex, grid, styleGrid) {
  if (!Array.isArray(grid) || grid.length === 0) return table;

  let next = table;
  const gridWidth = Math.max(...grid.map((line) => line.length));
  while (
    next.columns.length < columnIndex + gridWidth &&
    next.columns.length < TABLE_MAX_COLUMNS
  ) {
    next = addColumn(next);
  }

  let lines = grid;
  let styleLines = styleGrid ?? null;
  let startRowIndex = rowIndex;
  if (rowIndex < 0) {
    const [titles, ...rest] = grid;
    if (styleLines) styleLines = styleLines.slice(1);
    const columns = next.columns.map((column, index) => {
      const title = titles[index - columnIndex];
      return title === undefined ? column : { ...column, label: title };
    });
    next = { ...next, columns };
    lines = rest;
    startRowIndex = 0;
  }

  while (
    next.rows.length < startRowIndex + lines.length &&
    next.rows.length < TABLE_MAX_ROWS
  ) {
    next = addRow(next);
  }

  const rows = next.rows.map((row, index) => {
    const line = lines[index - startRowIndex];
    if (!line) return row;
    const cells = { ...row.cells };
    line.forEach((text, offset) => {
      const column = next.columns[columnIndex + offset];
      if (!column) return;
      if (text) cells[column.id] = text;
      else delete cells[column.id];
    });
    return { ...row, cells };
  });

  if (!styleLines) return { ...next, rows };

  const isSameColor = (a, b) =>
    String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
  const cellStyles = { ...next.cellStyles };
  rows.forEach((row, index) => {
    const line = lines[index - startRowIndex];
    const styleLine = styleLines[index - startRowIndex];
    if (!line) return;
    line.forEach((_, offset) => {
      const column = next.columns[columnIndex + offset];
      if (!column) return;
      const key = getTableCellKey(row.id, column.id);
      const pasted = styleLine?.[offset];
      const cellStyle = {};
      if (pasted) {
        if (Boolean(pasted.bold) !== Boolean(column.bold)) {
          cellStyle.bold = Boolean(pasted.bold);
        }
        if (pasted.italic) cellStyle.italic = true;
        if (pasted.align && pasted.align !== column.align) {
          cellStyle.align = pasted.align;
        }
        if (
          pasted.textColor &&
          !isSameColor(pasted.textColor, next.style.textColor)
        ) {
          cellStyle.textColor = pasted.textColor;
        }
        const tableFill = next.style.hasBackground
          ? next.style.fillColor
          : "#ffffff";
        if (pasted.fillColor && !isSameColor(pasted.fillColor, tableFill)) {
          cellStyle.fillColor = pasted.fillColor;
        }
      }
      if (Object.keys(cellStyle).length > 0) cellStyles[key] = cellStyle;
      else delete cellStyles[key];
    });
  });

  return { ...next, rows, cellStyles };
}
