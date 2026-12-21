import { useSelector } from "react-redux";

import { selectSelectedItems } from "Features/selection/selectionSlice";
import {
  selectCaptureFramingActive,
  selectEffectiveViewerKey,
} from "Features/viewers/utils/effectiveViewerKey";

import { Box } from "@mui/material";

import useIsWidestCoupledTab from "Features/layout/hooks/useIsWidestCoupledTab";
import useToolbarDrag from "Features/mapEditor/hooks/useToolbarDrag";
import {
  isThreedFamilyViewerKey,
  matchesActiveViewerKey,
} from "Features/viewers/utils/threedViewerKeys";

import useBaseMap from "../hooks/useBaseMap";
import ToolbarEditBaseMap from "./ToolbarEditBaseMap";
import ToolbarEditPrintZone from "./ToolbarEditPrintZone";

// Edit toolbar of the selected base map, where the edit toolbar of a
// selected annotation stands (PopperEditAnnotation): shown while the single
// selection item is a base map (`{ type: "BASE_MAP", id }` — a click on its
// image in 3D, on its name / sheet in 2D). One instance per editor
// (`viewerKey`), only the one of the displayed editor renders. While the
// PRINT ZONE of that base map is the selection target (2D: sheet frame /
// sheet label click, baseMaps.printZoneFocusedBaseMapId), the toolbar of
// the print zone (ToolbarEditPrintZone) stands in its place.
export default function PopperEditBaseMap({ viewerKey = null }) {
  // data

  const selectedItems = useSelector(selectSelectedItems);
  const activeViewerKey = useSelector(selectEffectiveViewerKey);
  const captureFramingActive = useSelector(selectCaptureFramingActive);
  const isWidest = useIsWidestCoupledTab();
  const printZoneFocusedBaseMapId = useSelector(
    (s) => s.baseMaps.printZoneFocusedBaseMapId
  );

  // helpers

  const shouldShow = viewerKey
    ? matchesActiveViewerKey(viewerKey, activeViewerKey)
    : activeViewerKey === "MAP";
  const item = selectedItems.length === 1 ? selectedItems[0] : null;
  const baseMapId =
    shouldShow && isWidest && !captureFramingActive && item?.type === "BASE_MAP"
      ? item.id
      : null;

  const baseMap = useBaseMap({ id: baseMapId });

  // drag

  const { dragOffset, isDragging, handleDragStart } = useToolbarDrag();

  // render

  // The live query keeps the previous record for one tick after the id
  // changed: never show the toolbar of another base map.
  if (!baseMapId || baseMap?.id !== baseMapId) return null;

  // The print zone only exists in the 2D editors, and not on photos.
  const isPrintZoneFocused =
    printZoneFocusedBaseMapId === baseMapId &&
    !isThreedFamilyViewerKey(activeViewerKey) &&
    !baseMap.isPhoto &&
    Boolean(baseMap.getPrintZone?.());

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
      }}
    >
      <Box sx={{ pointerEvents: "auto" }}>
        {isPrintZoneFocused ? (
          <ToolbarEditPrintZone
            baseMap={baseMap}
            onDragStart={handleDragStart}
          />
        ) : (
          <ToolbarEditBaseMap baseMap={baseMap} onDragStart={handleDragStart} />
        )}
      </Box>
    </Box>
  );
}
