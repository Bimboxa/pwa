import {
  TABLE_LINE_HEIGHT,
  TABLE_NOTE_FONT_RATIO,
  TABLE_NOTE_LINE_HEIGHT,
  TABLE_NOTE_MARGIN_TOP,
  getTableCellKey,
} from "../constants/tableConstants";

// Bold glyphs are wider than the regular ones the measure function reads.
const BOLD_WIDTH_RATIO = 1.06;

// Breaks a text into the lines that fit `maxWidth`: manual line breaks kept,
// words wrapped, a word wider than the cell cut anywhere (same rules as the
// CSS of TableContent: pre-wrap + overflow-wrap anywhere).
function wrapText(text, maxWidth, getWidth) {
  const lines = [];
  for (const paragraph of String(text ?? "").split("\n")) {
    let line = "";
    for (const token of paragraph.split(/(\s+)/)) {
      if (!token) continue;
      if (getWidth(line + token) <= maxWidth || !line.trim()) {
        // A single token wider than the cell: cut it character by character.
        if (!line.trim() && getWidth(line + token) > maxWidth) {
          let chunk = "";
          for (const char of token) {
            if (chunk && getWidth(chunk + char) > maxWidth) {
              lines.push(chunk);
              chunk = char;
            } else {
              chunk += char;
            }
          }
          line = chunk;
        } else {
          line += token;
        }
      } else {
        lines.push(line.trimEnd());
        line = token.trim() ? token : "";
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

// DOM-free layout of a NORMALIZED table, in page points from its top-left
// corner (y down) — for the exports that cannot read the rendered table.
// `measureText(text, fontSize)` returns the width of one line.
//
// Returns {
//   width, height,
//   columnEdges: [x…]  (columns.length + 1 values),
//   rowEdges: [y…]     (header line included when shown),
//   texts: [{ text, x, top, fontSize, lineHeight, align, bold, italic,
//             color }]  one entry per laid-out line; `x` is the anchor of
//             its alignment (left edge, centre or right edge of the text).
// }
//
// The line wrapping is computed with the measure function handed in, so the
// row heights can differ slightly from the browser's.
export default function getTableLayout(table, measureText) {
  const { columns, rows, hasHeader, header, style, cellStyles } = table;

  const columnEdges = [0];
  columns.forEach((column) => {
    columnEdges.push(columnEdges[columnEdges.length - 1] + column.width);
  });

  const getBlock = ({ text, fontSize, lineHeight, bold, width, marginTop }) => {
    const ratio = bold ? BOLD_WIDTH_RATIO : 1;
    const lines = wrapText(
      text,
      Math.max(1, width - 2 * style.paddingX),
      (value) => measureText(value, fontSize) * ratio
    );
    return {
      lines,
      fontSize,
      lineHeight,
      marginTop: marginTop ?? 0,
      height: lines.length * fontSize * lineHeight + (marginTop ?? 0),
    };
  };

  // One line of cells = [{ blocks, align, bold, italic, color }] per column.
  const lineCells = [];
  if (hasHeader) {
    lineCells.push(
      columns.map((column) => {
        const blocks = [
          getBlock({
            text: column.label,
            fontSize: header.fontSize,
            lineHeight: TABLE_LINE_HEIGHT,
            bold: header.bold,
            width: column.width,
          }),
        ];
        if (column.note) {
          blocks.push(
            getBlock({
              text: column.note,
              fontSize: header.fontSize * TABLE_NOTE_FONT_RATIO,
              lineHeight: TABLE_NOTE_LINE_HEIGHT,
              bold: false,
              width: column.width,
              marginTop: TABLE_NOTE_MARGIN_TOP,
            })
          );
        }
        return {
          blocks,
          align: header.align,
          bold: Boolean(header.bold),
          italic: false,
          color: header.textColor,
        };
      })
    );
  }
  rows.forEach((row) => {
    lineCells.push(
      columns.map((column) => {
        const cellStyle = cellStyles[getTableCellKey(row.id, column.id)] ?? {};
        const bold = Boolean(cellStyle.bold ?? column.bold);
        return {
          blocks: [
            getBlock({
              text: row.cells[column.id] ?? "",
              fontSize: style.fontSize,
              lineHeight: TABLE_LINE_HEIGHT,
              bold,
              width: column.width,
            }),
          ],
          align: cellStyle.align ?? column.align,
          bold,
          italic: Boolean(cellStyle.italic),
          color: cellStyle.textColor ?? style.textColor,
        };
      })
    );
  });

  const rowEdges = [0];
  const texts = [];
  lineCells.forEach((cells) => {
    const top = rowEdges[rowEdges.length - 1];
    const contentHeights = cells.map((cell) =>
      cell.blocks.reduce((sum, block) => sum + block.height, 0)
    );
    const rowHeight = Math.max(...contentHeights) + 2 * style.paddingY;

    cells.forEach((cell, columnIndex) => {
      const free = rowHeight - 2 * style.paddingY - contentHeights[columnIndex];
      const shift =
        style.verticalAlign === "TOP"
          ? 0
          : style.verticalAlign === "BOTTOM"
            ? free
            : free / 2;
      const left = columnEdges[columnIndex];
      const right = columnEdges[columnIndex + 1];
      const x =
        cell.align === "CENTER"
          ? (left + right) / 2
          : cell.align === "RIGHT"
            ? right - style.paddingX
            : left + style.paddingX;

      let y = top + style.paddingY + shift;
      cell.blocks.forEach((block, blockIndex) => {
        y += block.marginTop;
        block.lines.forEach((text) => {
          if (text.trim()) {
            texts.push({
              text,
              x,
              top: y,
              fontSize: block.fontSize,
              lineHeight: block.lineHeight,
              align: cell.align,
              // The header note is never bold.
              bold: blockIndex === 0 && cell.bold,
              italic: cell.italic,
              color: cell.color,
            });
          }
          y += block.fontSize * block.lineHeight;
        });
      });
    });

    rowEdges.push(top + rowHeight);
  });

  return {
    width: columnEdges[columnEdges.length - 1],
    height: rowEdges[rowEdges.length - 1],
    columnEdges,
    rowEdges,
    texts,
  };
}
