import { useSelector } from "react-redux";
import { selectSelectedItems } from "Features/selection/selectionSlice";

import useIsWidestCoupledTab from "Features/layout/hooks/useIsWidestCoupledTab";
import useToolbarDrag from "../hooks/useToolbarDrag";

import { Box } from "@mui/material";
import ToolbarEditAnnotations from "Features/annotations/components/ToolbarEditAnnotations";
import {
  selectCaptureFramingActive,
  selectEffectiveViewerKey,
} from "Features/viewers/utils/effectiveViewerKey";
import { matchesActiveViewerKey } from "Features/viewers/utils/threedViewerKeys";

export default function PopperEditAnnotations({
  viewerKey = null,
  allAnnotations,
  renderExtraSection = null,
  // Align / centre buttons of the multi-selection toolbar: 2D editor only
  // (a 3D selection mixes base maps and vertical planes).
  enableAlign = false,
}) {
  // data

  const selectedItems = useSelector(selectSelectedItems);
  // Mailles (MESH3D) are not annotations: a mailles-only selection belongs
  // to PopperEditMeshes3d. In a mixed selection they get their own section
  // below the annotations one (renderExtraSection).
  const hasAnnotationItems = selectedItems.some(
    (i) => !(i?.type === "NODE" && i?.nodeType === "MESH3D")
  );

  // Effective key, not the raw module key: the toolbar follows the editor
  // actually displayed (e.g. the Dessin module toggled to its 3D editor).
  const activeViewerKey = useSelector(selectEffectiveViewerKey);
  const isWidest = useIsWidestCoupledTab();

  // No edit toolbar while a capture frame owns the screen (Capture tool,
  // Export rapide, POV framing) — same rule as UILayer / PopperMapListings.
  // The selection itself is kept, so the toolbar comes back on exit.
  const captureFramingActive = useSelector(selectCaptureFramingActive);

  // Hidden (kept mounted) while a finger drags a point: on a phone the
  // toolbar covers the plan for nothing during the gesture.
  const touchPointDragActive = useSelector(
    (s) => s.mapEditor.touchPointDragActive
  );

  // Only show if viewerKey matches active viewer (or if viewerKey is not specified, show for MAP)
  const shouldShow = viewerKey
    ? matchesActiveViewerKey(viewerKey, activeViewerKey)
    : activeViewerKey === "MAP";

  const open =
    shouldShow &&
    isWidest &&
    !captureFramingActive &&
    hasAnnotationItems &&
    selectedItems.length > 1;

  // drag

  const { dragOffset, isDragging, handleDragStart } = useToolbarDrag();

  if (!open) return null;

  return (
    <Box
      sx={{
        position: "absolute",
        top: 16,
        left: "50%",
        transform: `translate(calc(-50% + ${dragOffset.x}px), ${dragOffset.y}px)`,
        zIndex: 1000,
        pointerEvents: "none",
        transition: isDragging.current ? "none" : "transform 0.1s ease-out",
        // Never taller than the editor: the toolbar scrolls its annotation
        // list instead of pushing its bottom tools out of the viewport.
        // A downward drag eats into the available height accordingly.
        display: touchPointDragActive ? "none" : "flex",
        maxHeight: `calc(100% - ${32 + Math.max(0, dragOffset.y)}px)`,
      }}
    >
      <Box
        sx={{
          pointerEvents: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 1,
          minHeight: 0,
          maxHeight: "100%",
        }}
      >
        <ToolbarEditAnnotations
          allAnnotations={allAnnotations}
          onDragStart={handleDragStart}
          enableAlign={enableAlign}
        />
        {renderExtraSection?.({ onDragStart: handleDragStart })}
      </Box>
    </Box>
  );
}
