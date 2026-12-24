import { useRef, useLayoutEffect, useState, useMemo } from "react";
import { useDispatch } from "react-redux";

import { setEditedTableAnnotationId } from "Features/tableAnnotations/tableAnnotationsSlice";

import usePxSizing from "../hooks/usePxSizing";

import TableContent from "Features/tableAnnotations/components/TableContent";

import { getTextPageScale } from "Features/annotations/constants/freeTextConstants";
import normalizeTable from "Features/tableAnnotations/utils/normalizeTable";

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

  const table = useMemo(() => normalizeTable(rawTable), [rawTable]);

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

  function handleDoubleClick(e) {
    if (!selected) return;
    e.stopPropagation();
    dispatch(setEditedTableAnnotationId(id));
  }

  // render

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
            </div>
          </foreignObject>
        </g>
      </g>
    </g>
  );
}
