const BLOCK_TAGS = new Set(["P", "DIV", "LI", "TR", "H1", "H2", "H3", "H4"]);
const ALIGN_BY_CSS = { left: "LEFT", center: "CENTER", right: "RIGHT" };

// CSS colour → "#rrggbb", or null (unknown notation, fully transparent).
export function cssColorToHex(value) {
  if (typeof value !== "string") return null;
  const color = value.trim().toLowerCase();
  if (!color || color === "transparent" || color === "inherit") return null;

  const hex = color.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const digits =
      hex[1].length === 3
        ? hex[1]
            .split("")
            .map((d) => d + d)
            .join("")
        : hex[1];
    return `#${digits}`;
  }

  const rgb = color.match(
    /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/
  );
  if (rgb) {
    if (rgb[4] !== undefined && parseFloat(rgb[4]) === 0) return null;
    const toHex = (n) =>
      Math.min(255, Number(n)).toString(16).padStart(2, "0");
    return `#${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`;
  }
  return null;
}

// Text of a cell: <br> and block elements become line breaks.
function getNodeText(node) {
  if (node.nodeType === 3) return node.nodeValue.replace(/\s*\n\s*/g, " ");
  if (node.nodeType !== 1) return "";
  if (node.tagName === "BR") return "\n";
  let text = "";
  node.childNodes.forEach((child) => {
    text += getNodeText(child);
  });
  return BLOCK_TAGS.has(node.tagName) ? `${text}\n` : text;
}

const isBoldWeight = (weight) =>
  weight === "bold" || weight === "bolder" || Number(weight) >= 600;

// Style of a cell, read on the cell and on what it wraps (spreadsheets put
// part of the formatting on an inner <span>): inline styles, the legacy
// `align` / `bgcolor` attributes and the <b> / <i> tags.
function getCellStyle(cell) {
  const elements = [cell, ...cell.querySelectorAll("*")];

  let bold = false;
  let italic = false;
  let textColor = null;
  elements.forEach((el) => {
    if (isBoldWeight(el.style?.fontWeight) || /^(B|STRONG)$/.test(el.tagName)) {
      bold = true;
    }
    if (el.style?.fontStyle === "italic" || /^(I|EM)$/.test(el.tagName)) {
      italic = true;
    }
    if (!textColor) {
      textColor =
        cssColorToHex(el.style?.color) ??
        cssColorToHex(el.getAttribute?.("color"));
    }
  });

  return {
    bold,
    italic,
    align:
      ALIGN_BY_CSS[cell.style?.textAlign] ??
      ALIGN_BY_CSS[(cell.getAttribute("align") ?? "").toLowerCase()] ??
      null,
    textColor,
    fillColor:
      cssColorToHex(cell.style?.backgroundColor) ??
      cssColorToHex(cell.getAttribute("bgcolor")),
  };
}

// Reads the first <table> of the HTML a spreadsheet (Google Sheets, Excel,
// LibreOffice) puts in the clipboard. The HTML is parsed in an inert document
// (DOMParser): nothing in it runs or loads.
// Returns { grid, styles } — two parallel grids, texts and
// { bold, italic, align, textColor, fillColor } — or null without a table.
// Merged cells are not kept: the text goes in the first cell of the merge.
export default function parseClipboardHtmlTable(html) {
  if (typeof html !== "string" || !/<table/i.test(html)) return null;

  const doc = new DOMParser().parseFromString(html, "text/html");
  const tableEl = doc.querySelector("table");
  if (!tableEl) return null;

  const grid = [];
  const styles = [];
  Array.from(tableEl.rows).forEach((tr) => {
    const texts = [];
    const cellStyles = [];
    Array.from(tr.cells).forEach((cell) => {
      texts.push(getNodeText(cell).replace(/\n+$/, "").trim());
      cellStyles.push(getCellStyle(cell));
      const span = Math.min(50, Number(cell.getAttribute("colspan")) || 1);
      for (let i = 1; i < span; i += 1) {
        texts.push("");
        cellStyles.push(null);
      }
    });
    if (texts.length > 0) {
      grid.push(texts);
      styles.push(cellStyles);
    }
  });

  return grid.length > 0 ? { grid, styles } : null;
}
