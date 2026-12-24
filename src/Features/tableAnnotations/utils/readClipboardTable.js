import parseClipboardHtmlTable from "./parseClipboardHtmlTable";
import parseClipboardTable, { isMultiCellGrid } from "./parseClipboardTable";

// What a paste event brings for a table: { grid, styles } when the clipboard
// holds several cells — `styles` (cell formatting) only when it comes with
// an HTML table, which is what spreadsheets write next to the plain text.
// null = not a multi-cell paste: the focused field keeps its native paste.
export default function readClipboardTable(clipboardData) {
  if (!clipboardData) return null;

  const fromHtml = parseClipboardHtmlTable(clipboardData.getData("text/html"));
  if (fromHtml && (fromHtml.grid.length > 1 || fromHtml.grid[0].length > 1)) {
    return fromHtml;
  }

  const grid = parseClipboardTable(clipboardData.getData("text/plain"));
  return isMultiCellGrid(grid) ? { grid, styles: null } : null;
}
