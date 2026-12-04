import { useState, useRef, useEffect } from "react";

import { Box, IconButton, Tooltip } from "@mui/material";
import { CenterFocusStrong as ResetIcon } from "@mui/icons-material";

import {
  getPreviewTransform,
  previewToImage,
  zoomPreviewAt,
} from "Features/localScans/utils/slicePreviewGeometry";

// below this pointer travel (px), a press + release is a click, not a pan
const CLICK_THRESHOLD = 4;
const INITIAL_VIEWPORT = { zoom: 1, x: 0, y: 0 };
const DEFAULT_MARKER_COLOR = "#ff3d00";

/**
 * Image viewer with wheel zoom (anchored on the cursor), drag pan and an
 * optional point picker.
 *
 * `points` are expressed in image pixels (natural size of the image).
 * While `picking`, a click adds a point; a click with 2 points already set
 * starts a new pair.
 */
export default function ImageZoomPanPicker({
  url,
  picking = false,
  points = [],
  onPointsChange,
  // color of the picked points and of the segment between them
  markerColor = DEFAULT_MARKER_COLOR,
}) {
  // strings

  const resetS = "Recadrer";

  // state

  const [size, setSize] = useState(null);
  const [imageSize, setImageSize] = useState(null);
  const [viewport, setViewport] = useState(INITIAL_VIEWPORT);
  const [cursor, setCursor] = useState(null);
  const [panning, setPanning] = useState(false);

  const containerRef = useRef(null);
  const sizeRef = useRef(null);
  const dragRef = useRef(null);

  // helpers

  const transform =
    size && imageSize ? getPreviewTransform(size, imageSize, viewport) : null;

  function getLocalPoint(e) {
    const rect = containerRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function toPreview(point) {
    return {
      x: point.x * transform.scale + transform.x,
      y: point.y * transform.scale + transform.y,
    };
  }

  const previewPoints = transform ? points.map(toPreview) : [];
  const showRubberBand = picking && previewPoints.length === 1 && cursor;

  // effects

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      sizeRef.current = { width, height };
      setSize({ width, height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // non-passive wheel listener: the zoom must not scroll the dialog
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    function handleWheel(e) {
      e.preventDefault();
      if (!sizeRef.current) return;
      const rect = el.getBoundingClientRect();
      const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const factor = Math.exp(-e.deltaY * 0.002);
      setViewport((v) => zoomPreviewAt(v, factor, point, sizeRef.current));
    }
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  useEffect(() => {
    setImageSize(null);
    setViewport(INITIAL_VIEWPORT);
  }, [url]);

  // handlers

  function handleImageLoad(e) {
    setImageSize({
      width: e.target.naturalWidth,
      height: e.target.naturalHeight,
    });
  }

  function handlePointerDown(e) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      start: getLocalPoint(e),
      viewport,
      moved: false,
    };
  }

  function handlePointerMove(e) {
    const point = getLocalPoint(e);
    setCursor(point);

    const drag = dragRef.current;
    if (!drag) return;
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < CLICK_THRESHOLD) return;
    drag.moved = true;
    setPanning(true);
    setViewport({
      ...drag.viewport,
      x: drag.viewport.x + dx,
      y: drag.viewport.y + dy,
    });
  }

  function handlePointerUp(e) {
    const drag = dragRef.current;
    dragRef.current = null;
    setPanning(false);
    if (!drag || drag.moved || !picking || !transform) return;

    const point = previewToImage(getLocalPoint(e), transform);
    const isInImage =
      point.x >= 0 &&
      point.y >= 0 &&
      point.x <= imageSize.width &&
      point.y <= imageSize.height;
    if (!isInImage) return;

    onPointsChange?.(points.length >= 2 ? [point] : [...points, point]);
  }

  function handlePointerLeave() {
    setCursor(null);
  }

  function handleReset() {
    setViewport(INITIAL_VIEWPORT);
  }

  // render

  return (
    <Box
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      sx={{
        position: "relative",
        width: 1,
        height: 1,
        overflow: "hidden",
        bgcolor: "background.default",
        touchAction: "none",
        userSelect: "none",
        cursor: panning ? "grabbing" : picking ? "crosshair" : "grab",
      }}
    >
      {url && (
        <Box
          component="img"
          src={url}
          onLoad={handleImageLoad}
          draggable={false}
          sx={{
            position: "absolute",
            top: 0,
            left: 0,
            maxWidth: "none",
            transformOrigin: "0 0",
            pointerEvents: "none",
            visibility: transform ? "visible" : "hidden",
            ...(transform && {
              width: imageSize.width,
              height: imageSize.height,
              transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
            }),
          }}
        />
      )}

      <Box
        component="svg"
        sx={{
          position: "absolute",
          inset: 0,
          width: 1,
          height: 1,
          pointerEvents: "none",
        }}
      >
        {previewPoints.length === 2 && (
          <line
            x1={previewPoints[0].x}
            y1={previewPoints[0].y}
            x2={previewPoints[1].x}
            y2={previewPoints[1].y}
            stroke={markerColor}
            strokeWidth={2}
          />
        )}
        {showRubberBand && (
          <line
            x1={previewPoints[0].x}
            y1={previewPoints[0].y}
            x2={cursor.x}
            y2={cursor.y}
            stroke={markerColor}
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
        )}
        {previewPoints.map((point, index) => (
          <g key={index}>
            <circle
              cx={point.x}
              cy={point.y}
              r={6}
              fill="none"
              stroke="white"
              strokeWidth={3}
            />
            <circle
              cx={point.x}
              cy={point.y}
              r={6}
              fill="none"
              stroke={markerColor}
              strokeWidth={1.5}
            />
            <circle cx={point.x} cy={point.y} r={1.5} fill={markerColor} />
          </g>
        ))}
      </Box>

      <Tooltip title={resetS}>
        <IconButton
          size="small"
          onClick={handleReset}
          onPointerDown={(e) => e.stopPropagation()}
          sx={{
            position: "absolute",
            right: 8,
            bottom: 8,
            bgcolor: "background.paper",
            boxShadow: 1,
            "&:hover": { bgcolor: "background.paper" },
          }}
        >
          <ResetIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </Box>
  );
}
