// Parses the text a spreadsheet puts in the clipboard (tab-separated cells,
// one line per row, a cell holding a line break or a tab wrapped in double
// quotes with "" as the escaped quote) into a grid of strings.
// Returns [] when the text is empty.
export default function parseClipboardTable(text) {
  if (typeof text !== "string" || text.length === 0) return [];

  const source = text.replace(/\r\n?/g, "\n");
  const grid = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  let cellStart = true;

  const pushCell = () => {
    row.push(cell);
    cell = "";
    cellStart = true;
  };
  const pushRow = () => {
    pushCell();
    grid.push(row);
    row = [];
  };

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"' && cellStart) {
      inQuotes = true;
      cellStart = false;
    } else if (char === "\t") {
      pushCell();
    } else if (char === "\n") {
      pushRow();
    } else {
      cell += char;
      cellStart = false;
    }
  }
  // Last row (spreadsheets end the text with a line break: no empty row).
  if (cell.length > 0 || row.length > 0) pushRow();

  return grid;
}

// True when the pasted text holds several columns. A text without any tab
// (even on several lines) stays the native paste of the focused field: it is
// far more often a multi-line text than a single spreadsheet column.
export function isMultiCellGrid(grid) {
  return grid.some((line) => line.length > 1);
}
