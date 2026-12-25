import { useSelector } from "react-redux";

import { selectSelectedItems } from "Features/selection/selectionSlice";

import useSelectedAnnotation from "Features/annotations/hooks/useSelectedAnnotation";
import useIsWidestCoupledTab from "Features/layout/hooks/useIsWidestCoupledTab";
import useSelectedNodes from "../hooks/useSelectedNodes";
import useToolbarDrag from "../hooks/useToolbarDrag";

import { Box } from "@mui/material";
import ToolbarEditAnnotation from "Features/annotations/components/ToolbarEditAnnotation";
import {
  selectCaptureFramingActive,
  selectEffectiveViewerKey,
} from "Features/viewers/utils/effectiveViewerKey";
import { matchesActiveViewerKey } from "Features/viewers/utils/threedViewerKeys";


export default function PopperEditAnnotation({ viewerKey = null }) {
  // data

  const anchorPosition = useSelector(
    (s) => s.mapEditor.annotationToolbarPosition
  );

  const { node: selectedNode } = useSelectedNodes();

  // Effective key, not the raw module key: the toolbar follows the editor
  // actually displayed (e.g. the Dessin module toggled to its 3D editor).
  const activeViewerKey = useSelector(selectEffectiveViewerKey);
  const selectedAnnotation = useSelectedAnnotation();
  const selectedItems = useSelector(selectSelectedItems);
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

  // Note: used annotationType if available in item (it wasn't in InteractionLayer), falling back to selectedAnnotation logic
  const type = selectedNode?.annotationType || selectedAnnotation?.type;

  // helpers

  // Only show if viewerKey matches active viewer (or if viewerKey is not specified, show for MAP)
  const shouldShow = viewerKey
    ? matchesActiveViewerKey(viewerKey, activeViewerKey)
    : activeViewerKey === "MAP";

  // Only show single toolbar when exactly 1 item is selected (not multi-selection)
  const isSingleSelection = selectedItems.length === 1;

  const open =
    shouldShow &&
    isSingleSelection &&
    isWidest &&
    !captureFramingActive &&
    ["MARKER", "POINT", "DETAIL", "POLYLINE", "POLYGON", "IMAGE", "RECTANGLE", "STRIP", "LINEAR_LAYOUT", "BASE_MAP_LINK", "OBJECT_3D", "BLOCK_INSTANCE", "RULER", "COTE", "DISC", "CUT_LINE", "REVOLUTION_AXIS", "REVOLUTION_AXIS_PLACEMENT"].includes(type) &&
    selectedNode?.nodeType === "ANNOTATION";

  // drag

  const { dragOffset, isDragging, handleDragStart } = useToolbarDrag();

  if (!open) return null;

  return (
    <Box
      sx={{
        position: "absolute",
        display: touchPointDragActive ? "none" : "block",
        top: 16,
        left: "50%",
        transform: `translate(calc(-50% + ${dragOffset.x}px), ${dragOffset.y}px)`,
        zIndex: 1000,
        pointerEvents: "none",
        transition: isDragging.current ? "none" : "transform 0.1s ease-out",
      }}
    >
      <Box sx={{ pointerEvents: "auto" }}>
        <ToolbarEditAnnotation onDragStart={handleDragStart} />
      </Box>
    </Box>
  );
}
