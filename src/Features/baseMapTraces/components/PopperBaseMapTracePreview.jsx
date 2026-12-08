import { useEffect, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";

import { selectSelectedItems } from "Features/selection/selectionSlice";
import { toggleTraceFlipped } from "../baseMapTracesSlice";

import {
  selectCaptureFramingActive,
  selectEffectiveViewerKey,
} from "Features/viewers/utils/effectiveViewerKey";

import { Box, IconButton, Paper, Tooltip, Typography } from "@mui/material";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import FlipIcon from "@mui/icons-material/Flip";

import MapEditorViewport from "Features/mapEditorGeneric/components/MapEditorViewport";
import NodeSvgImage from "Features/mapEditorGeneric/components/NodeSvgImage";
import PanelResizeHandle from "Features/layout/components/PanelResizeHandle";

import usePanelDrag from "Features/layout/hooks/usePanelDrag";
import usePanelResize from "Features/layout/hooks/usePanelResize";

import { useTraceHover } from "../services/traceHoverStore";
import { OFFSET_ZONE_COLOR } from "Features/offsetZones/utils/offsetZonePredicates";
import { matchesActiveViewerKey } from "Features/viewers/utils/threedViewerKeys";

const DEFAULT_WIDTH = 420;
const DEFAULT_HEIGHT = 320;

function isTypingTarget(target) {
  const tag = target?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable;
}

// Preview of the base map whose trace is selected in the 2D editor
// (LayerBaseMapTraces2d): a floating panel — draggable by its header,
// resizable, top right at first — showing the image of the VERTICAL base map
// in a local pan / zoom viewport (same building blocks as
// ElevationBaseMapViewer). While the add-point helper is shown on the trace,
// a 1px red vertical line follows it on the image: where the new point cuts
// the base map.
// Header: « Retourner » (hotkey S) flips the side the base map is looked at
// from: the image is shown mirrored (seen from behind) and the triangle of
// the helper changes side. A view option only — the plane of the base map
// and its trace are not touched.
// One instance per editor (`viewerKey`), only the displayed one renders.
export default function PopperBaseMapTracePreview({
  traces,
  viewerKey = null,
}) {
  const dispatch = useDispatch();

  // strings

  const flipS = "Retourner la vue (S)";

  // data

  const selectedItems = useSelector(selectSelectedItems);
  const activeViewerKey = useSelector(selectEffectiveViewerKey);
  const captureFramingActive = useSelector(selectCaptureFramingActive);
  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const hover = useTraceHover();

  const shouldShow = viewerKey
    ? matchesActiveViewerKey(viewerKey, activeViewerKey)
    : activeViewerKey === "MAP";
  const selectedId =
    selectedItems.length === 1 && selectedItems[0].type === "BASE_MAP"
      ? selectedItems[0].id
      : null;
  const entry =
    shouldShow && selectedId && !captureFramingActive
      ? (traces?.find((t) => t.baseMap.id === selectedId) ?? null)
      : null;
  const baseMap = entry?.baseMap ?? null;
  const baseMapId = baseMap?.id ?? null;
  const imageUrl = baseMap?.getUrl?.();
  const imageSize = baseMap?.getImageSize?.();
  const width = imageSize?.width;
  const height = imageSize?.height;

  // state

  const viewportRef = useRef(null);
  const paperRef = useRef(null);
  const { position, isDragging, handleMouseDown } = usePanelDrag();
  const {
    size,
    handleResizeMouseDown,
    reset: resetSize,
  } = usePanelResize({
    paperRef,
    anchor: "right",
    minHeight: 160,
  });

  // helpers

  const flipped = useSelector((s) =>
    Boolean(baseMapId && s.baseMapTraces.flippedByBaseMapId[baseMapId])
  );
  const hoverX = hover && hover.baseMapId === baseMapId ? hover.x : null;

  // Fit the image in the viewport when the previewed base map changes.
  useEffect(() => {
    if (!baseMapId || !width || !height) return undefined;
    let raf;
    const fit = () => {
      const vp = viewportRef.current;
      const { width: vw, height: vh } = vp?.getViewportSize?.() ?? {};
      if (!vw || !vh) {
        raf = requestAnimationFrame(fit);
        return;
      }
      const pad = 12;
      const k = Math.min((vw - pad * 2) / width, (vh - pad * 2) / height) || 1;
      vp.setCameraMatrix({
        x: vw / 2 - (width / 2) * k,
        y: vh / 2 - (height / 2) * k,
        k,
      });
    };
    fit();
    return () => raf && cancelAnimationFrame(raf);
  }, [baseMapId, width, height]);

  // handlers

  const flipRef = useRef(null);
  flipRef.current = () => {
    if (baseMapId) dispatch(toggleTraceFlipped(baseMapId));
  };

  // Hotkey S while the preview is shown (not while typing or drawing).
  const hotkeyEnabled = Boolean(entry) && !enabledDrawingMode;
  useEffect(() => {
    if (!hotkeyEnabled) return undefined;
    function onKeyDown(e) {
      if (e.key !== "s" && e.key !== "S") return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      flipRef.current?.();
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [hotkeyEnabled]);

  // render

  if (!entry) return null;

  return (
    <Paper
      ref={paperRef}
      elevation={4}
      data-capture-hide
      sx={{
        position: "absolute",
        top: 60,
        right: 16,
        zIndex: 10,
        width: size?.width ?? DEFAULT_WIDTH,
        height: size && size.height !== "auto" ? size.height : DEFAULT_HEIGHT,
        maxWidth: "calc(100% - 32px)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        borderRadius: 3,
        border: "1px solid",
        borderColor: "panel.border",
        pointerEvents: "auto",
        transform: `translate(${position.x}px, ${position.y}px)`,
        transition: isDragging.current ? "none" : "transform 0.1s ease-out",
      }}
    >
      {/* Draggable header */}
      <Box
        onMouseDown={handleMouseDown}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          pl: 0.25,
          pr: 0.5,
          py: 0.25,
          bgcolor: "panel.headerBg",
          borderBottom: "1px solid",
          borderColor: "panel.border",
          cursor: "grab",
          "&:active": { cursor: "grabbing" },
          userSelect: "none",
        }}
      >
        <DragIndicatorIcon fontSize="small" sx={{ color: "panel.textLight" }} />
        <Typography
          variant="body2"
          noWrap
          sx={{ fontWeight: 600, color: "panel.textPrimary", flex: 1 }}
        >
          {baseMap.name}
        </Typography>
        <Tooltip title={flipS} arrow>
          <IconButton
            size="small"
            color={flipped ? "primary" : "default"}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => flipRef.current?.()}
          >
            <FlipIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
      </Box>

      {/* Image of the base map, local pan / zoom */}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          position: "relative",
          bgcolor: "background.default",
        }}
      >
        <MapEditorViewport ref={viewportRef}>
          {/* flipped: seen from behind, mirrored about the vertical axis */}
          <g
            transform={
              flipped && width
                ? `translate(${width}, 0) scale(-1, 1)`
                : undefined
            }
          >
            {imageUrl && width && height && (
              <NodeSvgImage src={imageUrl} width={width} height={height} />
            )}
            {/* where the hovered point of the trace cuts the base map */}
            {hoverX != null && width && height && (
              <line
                x1={hoverX * width}
                y1={0}
                x2={hoverX * width}
                y2={height}
                stroke={OFFSET_ZONE_COLOR}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
                style={{ pointerEvents: "none" }}
              />
            )}
          </g>
        </MapEditorViewport>
      </Box>

      {/* bottom band: resize handle (the panel is anchored to the right) */}
      <Box
        sx={{
          position: "relative",
          flexShrink: 0,
          height: 20,
          borderTop: "1px solid",
          borderColor: "panel.border",
          bgcolor: "panel.headerBg",
        }}
      >
        <PanelResizeHandle
          onMouseDown={handleResizeMouseDown}
          onDoubleClick={resetSize}
          corner="bottom-left"
        />
      </Box>
    </Paper>
  );
}
