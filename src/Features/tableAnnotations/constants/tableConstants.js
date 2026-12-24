// TABLE annotation — a table (columns / rows / header) placed on a base map.
//
// Everything that describes the table lives in ONE object, `annotation.table`
// (and `annotationTemplate.table`, the table a new annotation starts from):
//
//   {
//     version: 1,
//     columns: [{ id, label, note, width, align, bold }],
//     rows: [{ id, cells: { [columnId]: text } }],
//     hasHeader,
//     header: { fontSize, bold, align, textColor, fillColor, hasBackground },
//     style: {
//       fontFamily, fontSize, textColor, fillColor, hasBackground,
//       borderColor, borderWidth, paddingX, paddingY, verticalAlign,
//     },
//     cellStyles: { [`${rowId}|${columnId}`]: { bold, italic, align,
//       textColor, fillColor } },
//   }
//
// Sizes (column widths, font sizes, paddings, border width) are PAGE POINTS
// of the base map's print zone — same rule as FREE_TEXT (getTextPageScale).
// Read a stored table through `normalizeTable` only: it fills the defaults.

export const TABLE_VERSION = 1;

export const TABLE_ALIGN_OPTIONS = ["LEFT", "CENTER", "RIGHT"];
export const TABLE_VERTICAL_ALIGN_OPTIONS = ["TOP", "MIDDLE", "BOTTOM"];

export const TABLE_MIN_COLUMN_WIDTH = 12;
export const TABLE_MAX_COLUMN_WIDTH = 2000;
export const TABLE_DEFAULT_COLUMN_WIDTH = 90;

export const TABLE_MAX_COLUMNS = 40;
export const TABLE_MAX_ROWS = 500;

export const TABLE_DEFAULT_STYLE = {
  fontFamily: "Roboto",
  fontSize: 8,
  textColor: "#000000",
  fillColor: "#ffffff",
  hasBackground: true,
  borderColor: "#9e9e9e",
  borderWidth: 0.5,
  paddingX: 4,
  paddingY: 2,
  verticalAlign: "MIDDLE",
};

export const TABLE_DEFAULT_HEADER = {
  fontSize: 10,
  bold: false,
  align: "CENTER",
  textColor: "#000000",
  fillColor: "#f5f5f5",
  hasBackground: false,
};

export const TABLE_DEFAULT_COLUMN = {
  label: "",
  note: "",
  width: TABLE_DEFAULT_COLUMN_WIDTH,
  align: "LEFT",
  bold: false,
};

// Text metrics shared by the HTML renderer (TableContent) and the DOM-free
// layout (getTableLayout): line height of a cell, then the header note
// (small print under a column title) relative to the header font size.
export const TABLE_LINE_HEIGHT = 1.2;
export const TABLE_NOTE_FONT_RATIO = 0.5;
export const TABLE_NOTE_LINE_HEIGHT = 1.1;
export const TABLE_NOTE_MARGIN_TOP = 1;

// Separator of the `cellStyles` keys (ids are nanoids: no "|" inside).
export const TABLE_CELL_KEY_SEPARATOR = "|";

export function getTableCellKey(rowId, columnId) {
  return `${rowId}${TABLE_CELL_KEY_SEPARATOR}${columnId}`;
}
