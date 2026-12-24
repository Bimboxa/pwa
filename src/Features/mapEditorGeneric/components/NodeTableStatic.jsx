import { useRef, useLayoutEffect, useState, useMemo, useEffect } from "react";
import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import db from "App/db/db";

import usePxSizing from "../hooks/usePxSizing";
import usePendingAnnotationUpdates, {
  setPendingAnnotationUpdates,
  markPendingAnnotationUpdatesCommitted,
  clearPendingAnnotationUpdates,
} from "Features/annotations/hooks/usePendingAnnotationUpdates";

import TableContent from "Features/tableAnnotations/components/TableContent";

import { getTextPageScale } from "Features/annotations/constants/freeTextConstants";
import normalizeTable from "Features/tableAnnotations/utils/normalizeTable";
import readClipboardTable from "Features/tableAnnotations/utils/readClipboardTable";
import {
  pasteGrid,
  patchColumn,
  setCellText,
} from "Features/tableAnnotations/utils/tableEditOps";
import {
  TABLE_MAX_COLUMN_WIDTH,
  TABLE_MIN_COLUMN_WIDTH,
} from "Features/tableAnnotations/constants/tableConstants";

const SELECTION_COLOR = "#2196f3";

const isSameCell = (a, b) =>
  Boolean(a) &&
  Boolean(b) &&
  a.columnId === b.columnId &&
  (a.rowId ?? null) === (b.rowId ?? null);

// TABLE — a table (Features/tableAnnotations), FIXED relative to the base map
// like a FREE_TEXT: it zooms with the plan and every size of `annotation.table`
// (column widths, font sizes, paddings) is in page points of the print zone,
// the whole block being scaled by the page-pt → image-px scale.
//
// Geometry = the LABEL storage model (inline normalized targetPoint /
// labelPoint, no db.points), both points coincident: labelPoint is the
// TOP-LEFT corner of the table, so adding rows or columns never moves it.
// The block carries the LABEL_BOX part type: the whole LABEL drag pipeline
// applies unchanged.
//
// Edited in place on the selected table:
// - a double-click on a cell (or a column title) edits its text; while a
//   cell is edited a click on another cell moves there, Tab / Shift+Tab and
//   Enter walk the cells, Shift+Enter breaks the line, Escape cancels;
// - pasting several cells copied from a spreadsheet fills the table from the
//   edited cell, with their formatting (readClipboardTable);
// - one handle on the right border of each column drags its width. The row
//   heights are never stored — the browser lays the rows out from their
//   content, so they follow the text typed and the width dragged.
// The structure and the style are edited in the dialog (« Modifier le
// tableau » in the properties panel).
//
// Every write goes through saveTable: the table just written is merged over
// the DB prop (usePendingAnnotationUpdates) until the liveQuery catches up,
// so the fresh instance mounted by a deselection never shows the old table.
export default function NodeTableStatic({
  annotation,
  annotationOverride,
  hovered,
  selected,
  dragged,
  onSizeChange,
  containerK = 1,
}) {
  const dispatch = useDispatch();

  // helpers

  const data = { ...annotation, ...annotationOverride };
  const {
    id,
    targetPoint = { x: 0, y: 0 },
    labelPoint = targetPoint,
    table: dbTable,
    pageFormat = "A4",
    imageLongSidePx,
    pagePxPerPt,
    hidden,
  } = data;

  // --- pending write merged over the DB table ---

  const pending = usePendingAnnotationUpdates(id);
  const pendingTable = pending?.updates?.table;
  const storedTable = useMemo(
    () => normalizeTable(pendingTable ?? dbTable),
    [pendingTable, dbTable]
  );

  // Landed: the DB table now equals what was written.
  useEffect(() => {
    if (!pendingTable) return;
    const landed =
      JSON.stringify(normalizeTable(dbTable)) ===
      JSON.stringify(normalizeTable(pendingTable));
    if (landed) clearPendingAnnotationUpdates(id, pending);
  }, [pending, pendingTable, dbTable]);

  // Latest table for the handlers that run from refs / cleanups; updated
  // synchronously by saveTable so two writes in a row chain correctly.
  const tableRef = useRef(storedTable);
  tableRef.current = storedTable;

  async function saveTable(nextTable) {
    const table = normalizeTable(nextTable);
    tableRef.current = table;
    const entry = setPendingAnnotationUpdates(id, { table });
    try {
      await db.annotations.update(id, { table });
      markPendingAnnotationUpdatesCommitted(entry);
      dispatch(triggerAnnotationsUpdate());
    } catch (err) {
      console.error("[NodeTableStatic] table not saved", err);
      clearPendingAnnotationUpdates(id, entry);
    }
  }

  // --- column widths being dragged ---
  // { [columnId]: width } (page pt) during the drag only.
  const [liveWidths, setLiveWidths] = useState(null);

  const table = useMemo(() => {
    if (!liveWidths) return storedTable;
    return {
      ...storedTable,
      columns: storedTable.columns.map((column) =>
        liveWidths[column.id] === undefined
          ? column
          : { ...column, width: liveWidths[column.id] }
      ),
    };
  }, [storedTable, liveWidths]);

  // --- cell edited in place ---
  // { rowId, columnId, value } (rowId null = a column title). The ref is the
  // synchronous truth: handlers of the same event read what the previous one
  // just set.
  const [editing, setEditingState] = useState(null);
  const editingRef = useRef(null);
  const textareaRef = useRef(null);

  const setEditing = (next) => {
    editingRef.current = next;
    setEditingState(next);
  };

  const getCellText = (cell) => {
    const current = tableRef.current;
    if (cell.rowId == null) {
      return current.columns.find((c) => c.id === cell.columnId)?.label ?? "";
    }
    return (
      current.rows.find((r) => r.id === cell.rowId)?.cells[cell.columnId] ?? ""
    );
  };

  // Writes the text being typed when it differs from the stored one.
  const commitEditing = () => {
    const edited = editingRef.current;
    if (!edited) return;
    if (edited.value === getCellText(edited)) return;
    saveTable(
      edited.rowId == null
        ? patchColumn(tableRef.current, edited.columnId, { label: edited.value })
        : setCellText(
            tableRef.current,
            edited.rowId,
            edited.columnId,
            edited.value
          )
    );
  };

  const startEditing = (cell) => {
    commitEditing();
    setEditing({
      rowId: cell.rowId ?? null,
      columnId: cell.columnId,
      value: getCellText(cell),
    });
  };

  const stopEditing = () => {
    commitEditing();
    setEditing(null);
  };

  // Cells in reading order: the column titles (when shown), then the rows.
  const getNeighbourCell = (cell, { dRow = 0, dColumn = 0 }) => {
    const current = tableRef.current;
    const rowIds = [
      ...(current.hasHeader ? [null] : []),
      ...current.rows.map((r) => r.id),
    ];
    const columnIds = current.columns.map((c) => c.id);
    let rowIndex = rowIds.indexOf(cell.rowId ?? null) + dRow;
    let columnIndex = columnIds.indexOf(cell.columnId) + dColumn;
    if (columnIndex >= columnIds.length) {
      columnIndex = 0;
      rowIndex += 1;
    } else if (columnIndex < 0) {
      columnIndex = columnIds.length - 1;
      rowIndex -= 1;
    }
    if (rowIndex < 0 || rowIndex >= rowIds.length) return null;
    return { rowId: rowIds[rowIndex], columnId: columnIds[columnIndex] };
  };

  // Deselection (the node then unmounts: no blur event) saves the text
  // being typed and ends the edition.
  useEffect(() => {
    if (!selected) return;
    return () => {
      commitEditing();
      setEditing(null);
    };
  }, [selected]);

  // Focus the field of the cell that has just been opened, caret at the end.
  useEffect(() => {
    const el = textareaRef.current;
    if (!editing || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing?.rowId, editing?.columnId]);

  // page pt → image px (print zone of the base map, legacy A4 / A3 fallback);
  // one pt = one screen px in "SCREEN" px sizing.
  const { unitScale: pageScale } = usePxSizing({
    pageScale: getTextPageScale({ pagePxPerPt, pageFormat, imageLongSidePx }),
    containerK,
  });

  // Selection / hover outline: constant SCREEN size inside the scaled block.
  const uiScaleInBoxExpr = `calc(1 / (var(--map-zoom, 1) * ${(containerK || 1) * pageScale}))`;
  const outlineStyles = selected
    ? {
        outlineWidth: `calc(2px * ${uiScaleInBoxExpr})`,
        outlineStyle: hidden ? "dashed" : "solid",
        outlineColor: SELECTION_COLOR,
      }
    : hovered
      ? {
          outlineWidth: `calc(1px * ${uiScaleInBoxExpr})`,
          outlineStyle: "solid",
          outlineColor: SELECTION_COLOR,
        }
      : {};

  // --- DOM measure (the foreignObject needs the real block size) ---

  const [boxSize, setBoxSize] = useState({ w: 200, h: 60 });
  const boxRef = useRef(null);
  const lastNotifiedSize = useRef({ width: 0, height: 0 });

  useLayoutEffect(() => {
    if (!boxRef.current) return;
    const el = boxRef.current;
    const updateSize = () => {
      const realWidth = el.offsetWidth;
      const realHeight = el.offsetHeight;
      setBoxSize((prev) =>
        prev.w === realWidth && prev.h === realHeight
          ? prev
          : { w: realWidth, h: realHeight }
      );
      if (
        onSizeChange &&
        (Math.abs(lastNotifiedSize.current.width - realWidth) > 1 ||
          Math.abs(lastNotifiedSize.current.height - realHeight) > 1)
      ) {
        lastNotifiedSize.current = { width: realWidth, height: realHeight };
        onSizeChange({ width: realWidth, height: realHeight });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [table, onSizeChange]);

  // handlers — column width

  // The screen drag delta is converted to page pt through the real
  // on-screen scale of the block (bounding rect / layout width), which
  // absorbs the map zoom, containerK, the page scale and the browser zoom.
  function handleColumnResizePointerDown(e, column) {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = column.width;
    const rect = boxRef.current?.getBoundingClientRect();
    const screenScale =
      rect?.width && boxRef.current?.offsetWidth
        ? rect.width / boxRef.current.offsetWidth
        : 1;
    let lastWidth = null;

    const computeWidth = (clientX) =>
      Math.round(
        Math.min(
          TABLE_MAX_COLUMN_WIDTH,
          Math.max(
            TABLE_MIN_COLUMN_WIDTH,
            startWidth + (clientX - startX) / screenScale
          )
        )
      );

    const onMove = (ev) => {
      lastWidth = computeWidth(ev.clientX);
      setLiveWidths({ [column.id]: lastWidth });
    };
    const onUp = (ev) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      const finalWidth = lastWidth ?? computeWidth(ev.clientX);
      if (finalWidth !== startWidth) {
        // The pending table takes over from the live width in the same
        // render: nothing flashes back.
        saveTable(patchColumn(tableRef.current, column.id, { width: finalWidth }));
      }
      setLiveWidths(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  // handlers — cell edition

  function handleCellDoubleClick(cell, e) {
    if (!selected) return;
    e.stopPropagation();
    if (isSameCell(cell, editingRef.current)) return;
    startEditing(cell);
  }

  // While a cell is edited, a press on another cell moves the edition there
  // (the press never reaches the map: the block is then a "ui-overlay").
  function handleCellMouseDown(cell, e) {
    if (!editingRef.current || isSameCell(cell, editingRef.current)) return;
    e.preventDefault();
    startEditing(cell);
  }

  function handleEditorChange(e) {
    const edited = editingRef.current;
    if (!edited) return;
    setEditing({ ...edited, value: e.target.value });
  }

  function handleEditorKeyDown(e) {
    // The app hotkeys (Suppr, letters…) must not see what is typed.
    e.stopPropagation();
    const edited = editingRef.current;
    if (!edited) return;

    if (e.key === "Escape") {
      e.preventDefault();
      setEditing(null);
      return;
    }

    let move = null;
    if (e.key === "Tab") move = { dColumn: e.shiftKey ? -1 : 1 };
    else if (e.key === "Enter" && !e.shiftKey) move = { dRow: 1 };
    if (!move) return;

    e.preventDefault();
    const next = getNeighbourCell(edited, move);
    if (next) startEditing(next);
    else stopEditing();
  }

  // Focus lost to something else than another cell (a panel field…): save
  // and leave. A blur of a field already replaced by the next cell's one is
  // ignored.
  function handleEditorBlur(cell) {
    if (!isSameCell(cell, editingRef.current)) return;
    stopEditing();
  }

  // Several cells copied from a spreadsheet: fill the table from the edited
  // cell (texts + formatting). A single text stays the native paste.
  function handleEditorPaste(e) {
    const edited = editingRef.current;
    if (!edited) return;
    const pasted = readClipboardTable(e.clipboardData);
    if (!pasted) return;
    e.preventDefault();

    const current = tableRef.current;
    const rowIndex =
      edited.rowId == null
        ? -1
        : current.rows.findIndex((r) => r.id === edited.rowId);
    const columnIndex = current.columns.findIndex(
      (c) => c.id === edited.columnId
    );
    saveTable(
      pasteGrid(current, rowIndex, columnIndex, pasted.grid, pasted.styles)
    );
    // The edited cell now shows what was pasted into it.
    setEditing({ ...edited, value: getCellText(edited) });
  }

  // render

  // Right border of each column, in page pt from the left of the table.
  let edgeX = 0;
  const columnRightEdges = table.columns.map((column) => {
    edgeX += column.width;
    return { column, x: edgeX };
  });

  const editedCell = editing
    ? { rowId: editing.rowId, columnId: editing.columnId }
    : null;

  const dataProps = {
    "data-node-id": id,
    "data-node-entity-id": data.entityId,
    "data-node-listing-id": data.listingId,
    "data-node-type": "ANNOTATION",
    "data-annotation-type": "TABLE",
    "data-part-type": "LABEL_BOX",
    "data-interaction": "draggable",
  };

  return (
    <g {...dataProps} style={{ cursor: dragged ? "grabbing" : "pointer" }}>
      <g transform={`translate(${labelPoint.x}, ${labelPoint.y})`}>
        <g transform={`scale(${pageScale})`}>
          <foreignObject
            x={0}
            y={0}
            width={boxSize.w}
            height={boxSize.h}
            style={{ overflow: "visible" }}
          >
            <div
              ref={boxRef}
              data-part-type="LABEL_BOX"
              // A cell is edited: every press in the block belongs to the
              // edition, not to a drag of the table.
              data-interaction={editing ? "ui-overlay" : undefined}
              title={
                selected && !editing
                  ? "Double-clic sur une cellule : modifier son texte"
                  : undefined
              }
              style={{
                position: "relative",
                width: "max-content",
                boxSizing: "border-box",
                pointerEvents: "auto",
                userSelect: "none",
                opacity: hidden ? 0.5 : 1,
                cursor: dragged
                  ? "grabbing"
                  : editing
                    ? "cell"
                    : selected
                      ? "move"
                      : "pointer",
                ...outlineStyles,
              }}
            >
              <TableContent
                table={table}
                selectedCell={editedCell}
                onCellDoubleClick={handleCellDoubleClick}
                onCellMouseDown={handleCellMouseDown}
                cellEditor={
                  editing
                    ? {
                        ...editedCell,
                        value: editing.value,
                        textareaProps: {
                          ref: textareaRef,
                          onChange: handleEditorChange,
                          onKeyDown: handleEditorKeyDown,
                          onBlur: () => handleEditorBlur(editedCell),
                          onPaste: handleEditorPaste,
                        },
                      }
                    : null
                }
              />

              {/* Column width handles (selection only): one per column, on
                  its right border, constant SCREEN width. "ui-overlay": the
                  press is the handle's, not a drag of the table. */}
              {selected &&
                columnRightEdges.map(({ column, x }) => (
                  <div
                    key={column.id}
                    data-interaction="ui-overlay"
                    onPointerDown={(e) =>
                      handleColumnResizePointerDown(e, column)
                    }
                    onMouseDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                    title="Largeur de la colonne"
                    style={{
                      position: "absolute",
                      left: `${x}px`,
                      top: 0,
                      bottom: 0,
                      width: "10px",
                      marginLeft: "-5px",
                      transform: `scaleX(${uiScaleInBoxExpr})`,
                      transformOrigin: "center",
                      cursor: "col-resize",
                      pointerEvents: "auto",
                      touchAction: "none",
                      display: "flex",
                      justifyContent: "center",
                    }}
                  >
                    <div
                      style={{
                        width: "2px",
                        height: "100%",
                        backgroundColor: SELECTION_COLOR,
                        opacity:
                          liveWidths?.[column.id] !== undefined ? 1 : 0.45,
                      }}
                    />
                  </div>
                ))}
            </div>
          </foreignObject>
        </g>
      </g>
    </g>
  );
}
