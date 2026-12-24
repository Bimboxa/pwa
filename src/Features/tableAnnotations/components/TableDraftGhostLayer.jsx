import { useEffect, useMemo, useRef, useState } from "react";

import { useSelector } from "react-redux";

import usePxSizing from "Features/mapEditorGeneric/hooks/usePxSizing";

import TableContent from "./TableContent";

import { getTextPageScale } from "Features/annotations/constants/freeTextConstants";
import createDefaultTable from "../utils/createDefaultTable";
import normalizeTable from "../utils/normalizeTable";

const GHOST_OPACITY = 0.6;
const GHOST_OUTLINE_COLOR = "#2196f3";

// Ghost of the table about to be placed (« Tableau », « Créer une
// nomenclature »): while a TABLE draft is armed, the table follows the
// cursor at its real size, its TOP-LEFT corner on the cursor — the corner
// the click commits (useHandleCommitDrawing).
//
// Mounted in the annotations group of StaticMapContent: its local frame is
// the image-px frame of the base map. Pure overlay: no pointer event.
export default function TableDraftGhostLayer({
  containerK = 1,
  imageSize,
  pagePxPerPt,
}) {
  // data

  const draft = useSelector((s) => s.mapEditor.newAnnotation);
  const enabledDrawingMode = useSelector(
    (s) => s.mapEditor.enabledDrawingMode
  );
  const armed = draft?.type === "TABLE" && Boolean(enabledDrawingMode);
  const draftTable = draft?.table;
  const pageFormat = draft?.pageFormat ?? "A4";

  // state

  const groupRef = useRef(null);
  const boxRef = useRef(null);
  const [corner, setCorner] = useState(null);
  const [boxSize, setBoxSize] = useState({ w: 400, h: 80 });

  // helpers

  const table = useMemo(
    () => (armed ? normalizeTable(draftTable ?? createDefaultTable()) : null),
    [armed, draftTable]
  );

  const { unitScale: pageScale } = usePxSizing({
    pageScale: getTextPageScale({
      pagePxPerPt,
      pageFormat,
      imageLongSidePx: Math.max(imageSize?.width ?? 0, imageSize?.height ?? 0),
    }),
    containerK,
  });

  // effects — the corner follows the cursor

  useEffect(() => {
    if (!armed) {
      setCorner(null);
      return undefined;
    }
    let frame = null;
    let lastEvent = null;

    const update = () => {
      frame = null;
      const ctm = groupRef.current?.getScreenCTM?.();
      if (!ctm || !lastEvent) return;
      const point = new DOMPoint(
        lastEvent.clientX,
        lastEvent.clientY
      ).matrixTransform(ctm.inverse());
      setCorner({ x: point.x, y: point.y });
    };
    const onMove = (event) => {
      lastEvent = event;
      if (frame == null) frame = requestAnimationFrame(update);
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [armed]);

  // effects — real size of the block (the foreignObject needs it)

  const shown = armed && Boolean(corner);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    setBoxSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
  }, [table, shown]);

  // render

  return (
    <g ref={groupRef} style={{ pointerEvents: "none" }}>
      {shown && table && (
        <g transform={`translate(${corner.x}, ${corner.y})`}>
          <g transform={`scale(${pageScale})`}>
            <foreignObject
              x={0}
              y={0}
              width={boxSize.w}
              height={boxSize.h}
              style={{ overflow: "visible", pointerEvents: "none" }}
            >
              <div
                ref={boxRef}
                style={{
                  width: "max-content",
                  boxSizing: "border-box",
                  pointerEvents: "none",
                  userSelect: "none",
                  opacity: GHOST_OPACITY,
                  outline: `1px dashed ${GHOST_OUTLINE_COLOR}`,
                }}
              >
                <TableContent table={table} />
              </div>
            </foreignObject>
          </g>
        </g>
      )}
    </g>
  );
}
