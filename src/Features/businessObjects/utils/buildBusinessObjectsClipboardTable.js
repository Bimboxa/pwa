import buildBusinessObjectsTree, {
  getBusinessObjectsTreeDisplayMeta,
} from "./buildBusinessObjectsTree.js";
import expandBusinessObjectsTreeByGroup from "./expandBusinessObjectsTreeByGroup.js";
import expandBusinessObjectsTreeByAnnotationListing from "./expandBusinessObjectsTreeByAnnotationListing.js";
import getBusinessObjectQtyValue from "./getBusinessObjectQtyValue.js";
import { getBusinessObjectUnitText } from "./getBusinessObjectQtyKind.js";

// « Copier les données » of a business-object listing: the rows of the full
// tree (depth-first, "Décomposer par groupe" rows included) as a 4-column
// table — number / label / quantity / unit — to paste in a spreadsheet.
//
// Returns {rowsCount, text, html}:
// - text: tab-separated lines (text/plain);
// - html: a <table> (text/html) — the numbers are flagged as TEXT
//   (a spreadsheet must not read "2.1" as a decimal or "1.10" as 1.1) and
//   the quantities carry their raw value (x:num), whatever the locale.
//
// The quantity is the one computed from the linked annotations, in the
// row's unit, rounded to 2 decimals; empty when nothing is computed.
//
// businessObjects: rows of the listing;
// qtiesByObjectId / qtiesByGroupKeyByObjectId: useBusinessObjectQties();
// annotationGroups: the scope's groups, sorted;
// hasAutoNumbering: the number is the tree numbering, else the stored code;
// getUnit (optional): unit an object's quantity is read in (tasks read it
// in their ratio unit) — default: businessObject.unit;
// visibleObjectIds (optional Set): only the rows of these objects are kept
// (« Qté » toggle of the tree) — the numbering stays the full tree's;
// annotationListingSections (optional, « Ventiler par liste d'annotations »):
// getBusinessObjectAnnotationListingSections() — when not empty, the table
// is the tree repeated under one row per annotation listing, like the tree
// (`qtyOnly` then narrows each section; visibleObjectIds is ignored);
// headers: [number, label, quantity, unit] column titles.

const QTY_DECIMALS = 2;

function toCellText(value) {
  return String(value ?? "")
    .replace(/[\t\r\n]+/g, " ")
    .trim();
}

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function buildBusinessObjectsClipboardTable({
  businessObjects,
  qtiesByObjectId,
  qtiesByGroupKeyByObjectId,
  annotationGroups,
  hasAutoNumbering = false,
  getUnit,
  visibleObjectIds = null,
  annotationListingSections = null,
  qtyOnly = false,
  headers,
}) {
  const unitOf = getUnit ?? ((businessObject) => businessObject.unit);
  const byAnnotationListing = annotationListingSections?.length > 0;
  const flatTree = buildBusinessObjectsTree(businessObjects);
  const expandOptions = { annotationGroups, getUnit: unitOf };
  const expand = (options) =>
    byAnnotationListing
      ? expandBusinessObjectsTreeByAnnotationListing(flatTree, {
          ...expandOptions,
          sections: annotationListingSections,
          ...options,
        })
      : expandBusinessObjectsTreeByGroup(flatTree, {
          ...expandOptions,
          qtiesByGroupKeyByObjectId,
        });
  // numbering: the full tree's
  const tree = expand();
  const metas = getBusinessObjectsTreeDisplayMeta(tree);
  const visibleRowKeys =
    byAnnotationListing && qtyOnly
      ? new Set(expand({ qtyOnly: true }).map((entry) => entry.rowKey))
      : null;

  const allRows = tree.map((entry, index) => {
    const { businessObject, group } = entry;
    // header of an annotation listing: its name alone
    if (!businessObject)
      return {
        number: toCellText(hasAutoNumbering ? metas[index].number : ""),
        label: toCellText(entry.label),
        qty: null,
        qtyText: "",
        unit: "",
      };
    const unit = unitOf(businessObject);
    // a group header has no quantity of its own; a group item has the
    // object's quantity in that group; a row under an annotation listing
    // has its quantity in that listing
    const qties =
      group || entry.annotationListing
        ? entry.qties
        : qtiesByObjectId?.[businessObject.id];
    const rawQty = qties ? getBusinessObjectQtyValue(unit, qties) : null;
    const factor = 10 ** QTY_DECIMALS;
    const qty = Number.isFinite(rawQty)
      ? Math.round(rawQty * factor) / factor
      : null;
    return {
      number: toCellText(
        hasAutoNumbering
          ? metas[index].number
          : group
            ? ""
            : businessObject.code
      ),
      label: toCellText(entry.label ?? businessObject.label),
      qty,
      // fr-FR decimal comma, no thousands separator
      qtyText: qty == null ? "" : String(qty).replace(".", ","),
      unit: toCellText(getBusinessObjectUnitText(unit)),
    };
  });
  const rows = byAnnotationListing
    ? visibleRowKeys
      ? allRows.filter((_row, index) => visibleRowKeys.has(tree[index].rowKey))
      : allRows
    : visibleObjectIds
      ? allRows.filter((_row, index) =>
          visibleObjectIds.has(tree[index].businessObject.id)
        )
      : allRows;

  const headerCells = (headers ?? []).map(toCellText);
  const text = [
    headerCells,
    ...rows.map((row) => [row.number, row.label, row.qtyText, row.unit]),
  ]
    .map((cells) => cells.join("\t"))
    .join("\n");

  const textCell = (value) =>
    `<td style="mso-number-format:'\\@'">${escapeHtml(value)}</td>`;
  const htmlRows = rows.map(
    (row) =>
      `<tr>${textCell(row.number)}${textCell(row.label)}${
        row.qty == null
          ? "<td></td>"
          : `<td x:num="${row.qty}">${row.qtyText}</td>`
      }${textCell(row.unit)}</tr>`
  );
  const html = `<table><thead><tr>${headerCells
    .map((cell) => `<th>${escapeHtml(cell)}</th>`)
    .join("")}</tr></thead><tbody>${htmlRows.join("")}</tbody></table>`;

  return { rowsCount: rows.length, text, html };
}
