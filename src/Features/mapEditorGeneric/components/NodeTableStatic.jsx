import { useRef, useLayoutEffect, useState, useMemo, useEffect } from "react";
import { useDispatch } from "react-redux";

import { setEditedTableAnnotationId } from "Features/tableAnnotations/tableAnnotationsSlice";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import db from "App/db/db";

import usePxSizing from "../hooks/usePxSizing";

import TableContent from "Features/tableAnnotations/components/TableContent";

import { getTextPageScale } from "Features/annotations/constants/freeTextConstants";
import normalizeTable from "Features/tableAnnotations/utils/normalizeTable";
import {
  TABLE_MAX_COLUMN_WIDTH,
  TABLE_MIN_COLUMN_WIDTH,
} from "Features/tableAnnotations/constants/tableConstants";

const SELECTION_COLOR = "#2196f3";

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
// The content is edited in a dialog (double-click on the selected table, or
// the « Modifier le tableau » button of the properties panel).
//
// Column widths are also dragged on the map: a selected table shows one
// handle on the right border of each column. The row heights are never
// stored — the browser lays the rows out from their content, so they follow
// the width being dragged.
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
    table: rawTable,
    pageFormat = "A4",
    imageLongSidePx,
    pagePxPerPt,
    hidden,
  } = data;

  const storedTable = useMemo(() => normalizeTable(rawTable), [rawTable]);

  // --- column widths being dragged ---
  // { [columnId]: width } (page pt), kept after the drop until the stored
  // widths have caught up (DB write → liveQuery → new prop), so the old
  // width never flashes back.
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

  useEffect(() => {
    if (!liveWidths) return;
    const landed = storedTable.columns.every(
      (column) =>
        liveWidths[column.id] === undefined ||
        liveWidths[column.id] === column.width
    );
    if (landed) setLiveWidths(null);
  }, [storedTable, liveWidths]);

  const latestRef = useRef(null);
  latestRef.current = { storedTable };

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

  // handlers

  async function saveColumnWidth(columnId, width) {
    const { storedTable } = latestRef.current;
    try {
      await db.annotations.update(id, {
        table: {
          ...storedTable,
          columns: storedTable.columns.map((column) =>
            column.id === columnId ? { ...column, width } : column
          ),
        },
      });
      dispatch(triggerAnnotationsUpdate());
    } catch (err) {
      console.error("[NodeTableStatic] column width not saved", err);
      setLiveWidths(null);
    }
  }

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
        setLiveWidths({ [column.id]: finalWidth });
        saveColumnWidth(column.id, finalWidth);
      } else {
        setLiveWidths(null);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function handleDoubleClick(e) {
    if (!selected) return;
    e.stopPropagation();
    dispatch(setEditedTableAnnotationId(id));
  }

  // render

  // Right border of each column, in page pt from the left of the table.
  let edgeX = 0;
  const columnRightEdges = table.columns.map((column) => {
    edgeX += column.width;
    return { column, x: edgeX };
  });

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
              onDoubleClick={handleDoubleClick}
              title={selected ? "Double-clic : modifier le tableau" : undefined}
              style={{
                position: "relative",
                width: "max-content",
                boxSizing: "border-box",
                pointerEvents: "auto",
                userSelect: "none",
                opacity: hidden ? 0.5 : 1,
                cursor: dragged ? "grabbing" : selected ? "move" : "pointer",
                ...outlineStyles,
              }}
            >
              <TableContent table={table} />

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
                        opacity: liveWidths?.[column.id] !== undefined ? 1 : 0.45,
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
