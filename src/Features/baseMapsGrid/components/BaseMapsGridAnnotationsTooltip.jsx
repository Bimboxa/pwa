import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { Box } from "@mui/material";

import MapTooltip from "Features/mapEditorGeneric/components/MapTooltip";

import { getAnnotationNodeAtPointIn } from "Features/baseMapOverlays/utils/getOverlayAnnotationNodeAtPoint";

const TOOLTIP_OFFSET_PX = 15;

// Hover card of the annotations lying on the sheets of the base maps grid
// (same dark MapTooltip as the editors: template, quantities, linked
// quantities objects). The content of a sheet is `pointer-events: none` (a
// press pans the table, a click selects the sheet), so the annotation under
// the pointer is found by a geometric hit test inside the hovered sheet —
// same approach as OverlayAnnotationsTooltip.
//
// Mounted as a direct child of the grid's root box: that parent is the
// listened surface and the tooltip's positioning frame.
export default function BaseMapsGridAnnotationsTooltip({
  annotationsByBaseMapId,
}) {
  // data

  const annotations = useMemo(
    () => Object.values(annotationsByBaseMapId ?? {}).flat(),
    [annotationsByBaseMapId]
  );

  // state

  const [hoveredNode, setHoveredNode] = useState(null);
  const anchorRef = useRef(null);
  const tooltipRef = useRef(null);
  const positionRef = useRef({ x: 0, y: 0 });

  // helpers

  const hasAnnotations = annotations.length > 0;

  const applyPosition = () => {
    if (!tooltipRef.current) return;
    const { x, y } = positionRef.current;
    tooltipRef.current.style.transform = `translate(${x}px, ${y}px)`;
  };

  // effects

  useEffect(() => {
    const container = anchorRef.current?.parentElement;
    if (!container || !hasAnnotations) return;

    let frame = null;
    let lastEvent = null;

    const setNode = (node) =>
      setHoveredNode((prev) =>
        (prev?.nodeId ?? null) === (node?.nodeId ?? null) ? prev : node
      );

    const run = () => {
      frame = null;
      const event = lastEvent;
      if (!event) return;
      // at rest (no pan in progress), over a sheet
      const sheet =
        event.buttons === 0 ? event.target?.closest?.("[data-sheet-id]") : null;
      if (!sheet) {
        setNode(null);
        return;
      }
      const rect = container.getBoundingClientRect();
      positionRef.current = {
        x: event.clientX - rect.left + TOOLTIP_OFFSET_PX,
        y: event.clientY - rect.top + TOOLTIP_OFFSET_PX,
      };
      applyPosition();
      setNode(getAnnotationNodeAtPointIn(sheet, event.clientX, event.clientY));
    };

    const handleMove = (event) => {
      lastEvent = event;
      if (frame === null) frame = requestAnimationFrame(run);
    };
    const handleLeave = () => {
      lastEvent = null;
      setNode(null);
    };

    container.addEventListener("mousemove", handleMove);
    container.addEventListener("mousedown", handleLeave);
    container.addEventListener("mouseleave", handleLeave);
    container.addEventListener("wheel", handleLeave, { passive: true });
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      container.removeEventListener("mousemove", handleMove);
      container.removeEventListener("mousedown", handleLeave);
      container.removeEventListener("mouseleave", handleLeave);
      container.removeEventListener("wheel", handleLeave);
      setHoveredNode(null);
    };
  }, [hasAnnotations]);

  // Position the tooltip as soon as it mounts (no jump from 0,0).
  useLayoutEffect(applyPosition, [hoveredNode]);

  // render

  return (
    <Box
      ref={anchorRef}
      sx={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      {hoveredNode && (
        <MapTooltip
          ref={tooltipRef}
          hoveredNode={hoveredNode}
          annotations={annotations}
        />
      )}
    </Box>
  );
}
