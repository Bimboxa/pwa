import { getFreeTextFontStack } from "Features/annotations/constants/freeTextConstants";

import {
  TABLE_LINE_HEIGHT,
  TABLE_NOTE_FONT_RATIO,
  TABLE_NOTE_LINE_HEIGHT,
  TABLE_NOTE_MARGIN_TOP,
  getTableCellKey,
} from "../constants/tableConstants";

const CSS_ALIGN = { LEFT: "left", CENTER: "center", RIGHT: "right" };
const CSS_VERTICAL_ALIGN = { TOP: "top", MIDDLE: "middle", BOTTOM: "bottom" };

// Pure HTML renderer of a NORMALIZED table (normalizeTable). Every size is
// authored in CSS px = page points: the host scales the whole block (the map
// node through its page scale, the editor preview through a CSS zoom).
// Inline styles only — the block is also read by the image captures
// (html-to-image inside an SVG foreignObject).
//
// selectedCell: { rowId, columnId } (rowId null = header cell) — outlined.
// onCellClick({ rowId, columnId }): editor preview only.
export default function TableContent({ table, selectedCell, onCellClick }) {
  // helpers

  const { columns, rows, hasHeader, header, style, cellStyles } = table;
  const totalWidth = columns.reduce((sum, column) => sum + column.width, 0);
  const border =
    style.borderWidth > 0
      ? `${style.borderWidth}px solid ${style.borderColor}`
      : "none";

  const cellBaseStyle = {
    border,
    padding: `${style.paddingY}px ${style.paddingX}px`,
    margin: 0,
    boxSizing: "border-box",
    lineHeight: TABLE_LINE_HEIGHT,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    verticalAlign: CSS_VERTICAL_ALIGN[style.verticalAlign] ?? "middle",
    overflow: "hidden",
  };

  const isSelected = (rowId, columnId) =>
    Boolean(selectedCell) &&
    selectedCell.columnId === columnId &&
    (selectedCell.rowId ?? null) === (rowId ?? null);

  const getSelectionStyle = (rowId, columnId) =>
    isSelected(rowId, columnId)
      ? { outline: "1.5px solid #2196f3", outlineOffset: "-1.5px" }
      : null;

  const getClickProps = (rowId, columnId) =>
    onCellClick
      ? {
          onClick: () => onCellClick({ rowId, columnId }),
          style: { cursor: "pointer" },
        }
      : null;

  // render

  return (
    <table
      style={{
        tableLayout: "fixed",
        borderCollapse: "collapse",
        borderSpacing: 0,
        width: `${totalWidth}px`,
        margin: 0,
        fontFamily: getFreeTextFontStack(style.fontFamily),
        fontSize: `${style.fontSize}px`,
        color: style.textColor,
        backgroundColor: style.hasBackground ? style.fillColor : "transparent",
      }}
    >
      <colgroup>
        {columns.map((column) => (
          <col key={column.id} style={{ width: `${column.width}px` }} />
        ))}
      </colgroup>

      {hasHeader && (
        <thead>
          <tr>
            {columns.map((column) => {
              const clickProps = getClickProps(null, column.id);
              return (
                <th
                  key={column.id}
                  {...clickProps}
                  style={{
                    ...cellBaseStyle,
                    ...clickProps?.style,
                    fontSize: `${header.fontSize}px`,
                    fontWeight: header.bold ? "bold" : "normal",
                    textAlign: CSS_ALIGN[header.align] ?? "center",
                    color: header.textColor,
                    backgroundColor: header.hasBackground
                      ? header.fillColor
                      : "transparent",
                    ...getSelectionStyle(null, column.id),
                  }}
                >
                  {column.label || "\u00a0"}
                  {column.note && (
                    <div
                      style={{
                        fontSize: `${header.fontSize * TABLE_NOTE_FONT_RATIO}px`,
                        fontWeight: "normal",
                        lineHeight: TABLE_NOTE_LINE_HEIGHT,
                        marginTop: `${TABLE_NOTE_MARGIN_TOP}px`,
                      }}
                    >
                      {column.note}
                    </div>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
      )}

      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            {columns.map((column) => {
              const cellStyle =
                cellStyles[getTableCellKey(row.id, column.id)] ?? {};
              const bold = cellStyle.bold ?? column.bold;
              const clickProps = getClickProps(row.id, column.id);
              return (
                <td
                  key={column.id}
                  {...clickProps}
                  style={{
                    ...cellBaseStyle,
                    ...clickProps?.style,
                    fontWeight: bold ? "bold" : "normal",
                    fontStyle: cellStyle.italic ? "italic" : "normal",
                    textAlign:
                      CSS_ALIGN[cellStyle.align ?? column.align] ?? "left",
                    ...(cellStyle.textColor
                      ? { color: cellStyle.textColor }
                      : null),
                    ...(cellStyle.fillColor
                      ? { backgroundColor: cellStyle.fillColor }
                      : null),
                    ...getSelectionStyle(row.id, column.id),
                  }}
                >
                  {row.cells[column.id] || "\u00a0"}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
