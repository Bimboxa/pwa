import { nanoid } from "@reduxjs/toolkit";

import {
  TABLE_VERSION,
  TABLE_ALIGN_OPTIONS,
  TABLE_VERTICAL_ALIGN_OPTIONS,
  TABLE_DEFAULT_COLUMN,
  TABLE_DEFAULT_HEADER,
  TABLE_DEFAULT_STYLE,
  TABLE_MIN_COLUMN_WIDTH,
  TABLE_MAX_COLUMN_WIDTH,
} from "../constants/tableConstants";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

const pickNumber = (value, fallback, min, max) => {
  const n = Number(value);
  if (value === null || value === undefined || value === "") return fallback;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

const pickOption = (value, options, fallback) =>
  options.includes(value) ? value : fallback;

const pickColor = (value, fallback) =>
  typeof value === "string" && value ? value : fallback;

// Tolerant reader of a stored table: always returns a complete table object
// (at least one column and one row, every default filled). The single entry
// point of the renderer and of the editor — never read `annotation.table`
// field by field.
export default function normalizeTable(rawTable) {
  const raw = isObject(rawTable) ? rawTable : {};

  const rawColumns = Array.isArray(raw.columns) ? raw.columns : [];
  const columns = rawColumns.filter(isObject).map((column) => ({
    id: column.id ?? nanoid(),
    label: String(column.label ?? TABLE_DEFAULT_COLUMN.label),
    note: String(column.note ?? TABLE_DEFAULT_COLUMN.note),
    width: pickNumber(
      column.width,
      TABLE_DEFAULT_COLUMN.width,
      TABLE_MIN_COLUMN_WIDTH,
      TABLE_MAX_COLUMN_WIDTH
    ),
    align: pickOption(
      column.align,
      TABLE_ALIGN_OPTIONS,
      TABLE_DEFAULT_COLUMN.align
    ),
    bold: Boolean(column.bold),
  }));
  if (columns.length === 0) {
    columns.push({ ...TABLE_DEFAULT_COLUMN, id: nanoid() });
  }

  const rawRows = Array.isArray(raw.rows) ? raw.rows : [];
  const rows = rawRows.filter(isObject).map((row) => {
    const cells = {};
    for (const column of columns) {
      const text = isObject(row.cells) ? row.cells[column.id] : undefined;
      if (text !== undefined && text !== null && text !== "") {
        cells[column.id] = String(text);
      }
    }
    return { id: row.id ?? nanoid(), cells };
  });
  if (rows.length === 0) rows.push({ id: nanoid(), cells: {} });

  const rawStyle = isObject(raw.style) ? raw.style : {};
  const style = {
    fontFamily: rawStyle.fontFamily || TABLE_DEFAULT_STYLE.fontFamily,
    fontSize: pickNumber(rawStyle.fontSize, TABLE_DEFAULT_STYLE.fontSize, 1, 200),
    textColor: pickColor(rawStyle.textColor, TABLE_DEFAULT_STYLE.textColor),
    fillColor: pickColor(rawStyle.fillColor, TABLE_DEFAULT_STYLE.fillColor),
    hasBackground: rawStyle.hasBackground ?? TABLE_DEFAULT_STYLE.hasBackground,
    borderColor: pickColor(
      rawStyle.borderColor,
      TABLE_DEFAULT_STYLE.borderColor
    ),
    borderWidth: pickNumber(
      rawStyle.borderWidth,
      TABLE_DEFAULT_STYLE.borderWidth,
      0,
      20
    ),
    paddingX: pickNumber(rawStyle.paddingX, TABLE_DEFAULT_STYLE.paddingX, 0, 100),
    paddingY: pickNumber(rawStyle.paddingY, TABLE_DEFAULT_STYLE.paddingY, 0, 100),
    verticalAlign: pickOption(
      rawStyle.verticalAlign,
      TABLE_VERTICAL_ALIGN_OPTIONS,
      TABLE_DEFAULT_STYLE.verticalAlign
    ),
  };

  const rawHeader = isObject(raw.header) ? raw.header : {};
  const header = {
    fontSize: pickNumber(
      rawHeader.fontSize,
      TABLE_DEFAULT_HEADER.fontSize,
      1,
      200
    ),
    bold: rawHeader.bold ?? TABLE_DEFAULT_HEADER.bold,
    align: pickOption(
      rawHeader.align,
      TABLE_ALIGN_OPTIONS,
      TABLE_DEFAULT_HEADER.align
    ),
    textColor: pickColor(rawHeader.textColor, TABLE_DEFAULT_HEADER.textColor),
    fillColor: pickColor(rawHeader.fillColor, TABLE_DEFAULT_HEADER.fillColor),
    hasBackground: rawHeader.hasBackground ?? TABLE_DEFAULT_HEADER.hasBackground,
  };

  // Cell styles of rows / columns that no longer exist are dropped.
  const cellStyles = {};
  if (isObject(raw.cellStyles)) {
    const rowIds = new Set(rows.map((r) => r.id));
    const columnIds = new Set(columns.map((c) => c.id));
    for (const [key, cellStyle] of Object.entries(raw.cellStyles)) {
      if (!isObject(cellStyle) || Object.keys(cellStyle).length === 0) continue;
      const [rowId, columnId] = key.split("|");
      if (rowIds.has(rowId) && columnIds.has(columnId)) {
        cellStyles[key] = cellStyle;
      }
    }
  }

  return {
    version: TABLE_VERSION,
    columns,
    rows,
    hasHeader: raw.hasHeader ?? true,
    header,
    style,
    cellStyles,
  };
}
