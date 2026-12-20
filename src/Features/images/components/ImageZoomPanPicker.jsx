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
// grab radius of a handle (px): larger under a finger than under a mouse
const HANDLE_RADIUS_TOUCH = 30;
const HANDLE_RADIUS_MOUSE = 12;
// loupe shown while a handle is dragged (the finger hides it)
const LOUPE_SIZE = 116;
const LOUPE_ZOOM = 2.5;
// while aiming a pending point, it sits this far above the finger
const AIM_OFFSET = 64;
// pending point: same blinking fluorescent green as the map editor's
const PENDING_POINT_COLOR = "#00ff00";
const pendingPointSx = {
  "@keyframes pickerPendingPointBlink": {
    "0%, 100%": { opacity: 0.35 },
    "50%": { opacity: 1 },
  },
  animation: "pickerPendingPointBlink 1s infinite ease-in-out",
};

/**
 * Image viewer with zoom (wheel anchored on the cursor, two-finger pinch),
 * drag pan, an optional point picker and an optional quadrilateral.
 *
 * `points` are expressed in image pixels (natural size of the image).
 * While `picking`, a click adds a point; a click with 2 points already set
 * starts a new pair. The points can be dragged to adjust them.
 *
 * With `onPendingPointChange`, a finger (or a pen) no longer adds the point
 * directly, same UX as the touch drawing of the map editor: a tap, or a drag
 * aiming above the finger with the loupe, moves a PENDING point (blinking
 * green marker, `pendingPoint` in image px) that the parent commits with an
 * explicit control. The segment from the first point follows it. The camera
 * is then moved with two fingers. A mouse keeps clicking the points.
 *
 * `quad` (4 image px points: top-left, top-right, bottom-right, bottom-left)
 * shows a quadrilateral whose corners are dragged (onQuadChange).
 */
export default function ImageZoomPanPicker({
  url,
  picking = false,
  points = [],
  onPointsChange,
  pendingPoint = null,
  onPendingPointChange,
  quad = null,
  onQuadChange,
  // color of the picked points and of the segment between them
  markerColor = DEFAULT_MARKER_COLOR,
  onImageSizeChange,
}) {
  // strings

  const resetS = "Recadrer";

  // state

  const [size, setSize] = useState(null);
  // natural size of the loaded image, tagged with its url: the size of a
  // previous image is never applied to the next one, and a load event cannot
  // be lost to a reset running after it (blank viewer on WebKit)
  const [loadedImage, setLoadedImage] = useState(null);
  const [viewport, setViewport] = useState(INITIAL_VIEWPORT);
  const [cursor, setCursor] = useState(null);
  const [panning, setPanning] = useState(false);
  // image px position of the handle being dragged (loupe)
  const [draggedPoint, setDraggedPoint] = useState(null);

  const containerRef = useRef(null);
  const sizeRef = useRef(null);
  const dragRef = useRef(null);
  // pointerId -> local point, for the two-finger pinch
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);

  // helpers

  const imageSize = loadedImage?.url === url ? loadedImage.size : null;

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

  function clampToImage(point) {
    return {
      x: Math.min(Math.max(point.x, 0), imageSize.width),
      y: Math.min(Math.max(point.y, 0), imageSize.height),
    };
  }

  const previewPoints = transform ? points.map(toPreview) : [];
  const previewQuad = transform && quad ? quad.map(toPreview) : null;
  const quadExtensions = previewQuad ? getQuadExtensions(previewQuad) : [];
  const previewPending =
    transform && picking && pendingPoint ? toPreview(pendingPoint) : null;
  // free end of the segment being defined: the pending point, else the mouse
  const rubberBandEnd =
    picking && previewPoints.length === 1 ? (previewPending ?? cursor) : null;

  // Dashed prolongations of the quad edges, beyond each corner, long enough
  // to reach the border of the viewport (the svg clips them).
  function getQuadExtensions(quadPoints) {
    const center = { x: size.width / 2, y: size.height / 2 };
    const diagonal = Math.hypot(size.width, size.height);
    const extensions = [];
    quadPoints.forEach((a, index) => {
      const b = quadPoints[(index + 1) % quadPoints.length];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (!(length > 0)) return;
      const ux = (b.x - a.x) / length;
      const uy = (b.y - a.y) / length;
      [
        [a, -1],
        [b, 1],
      ].forEach(([from, sign]) => {
        const reach =
          diagonal + Math.hypot(from.x - center.x, from.y - center.y);
        extensions.push({
          x1: from.x,
          y1: from.y,
          x2: from.x + sign * ux * reach,
          y2: from.y + sign * uy * reach,
        });
      });
    });
    return extensions;
  }

  // Handle under the pointer: a quad corner, or a picked point.
  function findHandle(localPoint, pointerType) {
    const radius =
      pointerType === "mouse" ? HANDLE_RADIUS_MOUSE : HANDLE_RADIUS_TOUCH;
    let best = null;
    const test = (kind, index, point) => {
      const distance = Math.hypot(
        point.x - localPoint.x,
        point.y - localPoint.y
      );
      if (distance > radius) return;
      if (!best || distance < best.distance) {
        best = { kind, index, distance, point };
      }
    };
    previewQuad?.forEach((point, index) => test("QUAD", index, point));
    if (picking) {
      previewPoints.forEach((point, index) => test("POINT", index, point));
    }
    return best;
  }

  function getPinchState() {
    const [a, b] = [...pointersRef.current.values()];
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }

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
    setViewport(INITIAL_VIEWPORT);
  }, [url]);

  // handlers

  function handleImageLoad(e) {
    const nextSize = {
      width: e.target.naturalWidth,
      height: e.target.naturalHeight,
    };
    setLoadedImage({ url, size: nextSize });
    onImageSizeChange?.(nextSize);
  }

  function handlePointerDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const point = getLocalPoint(e);
    pointersRef.current.set(e.pointerId, point);

    // second finger: the gesture becomes a pinch (zoom + pan)
    if (pointersRef.current.size === 2) {
      dragRef.current = null;
      setDraggedPoint(null);
      pinchRef.current = { ...getPinchState(), viewport };
      setPanning(true);
      return;
    }
    if (pointersRef.current.size > 2) return;

    const handle = transform ? findHandle(point, e.pointerType) : null;
    dragRef.current = {
      start: point,
      viewport,
      moved: false,
      handle,
      // touch picking: the drag aims a pending point instead of panning
      aim:
        picking &&
        Boolean(onPendingPointChange) &&
        e.pointerType !== "mouse" &&
        !handle,
      // the handle keeps its offset to the pointer
      offset: handle
        ? { x: handle.point.x - point.x, y: handle.point.y - point.y }
        : null,
    };
  }

  function handlePointerMove(e) {
    const point = getLocalPoint(e);
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, point);
    }
    if (e.pointerType === "mouse") setCursor(point);

    const pinch = pinchRef.current;
    if (pinch) {
      if (pointersRef.current.size < 2 || !sizeRef.current) return;
      const { distance, center } = getPinchState();
      if (!(pinch.distance > 0) || !(distance > 0)) return;
      const zoomed = zoomPreviewAt(
        pinch.viewport,
        distance / pinch.distance,
        pinch.center,
        sizeRef.current
      );
      setViewport({
        ...zoomed,
        x: zoomed.x + center.x - pinch.center.x,
        y: zoomed.y + center.y - pinch.center.y,
      });
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < CLICK_THRESHOLD) return;
    drag.moved = true;

    if (drag.handle && transform) {
      const imagePoint = clampToImage(
        previewToImage(
          { x: point.x + drag.offset.x, y: point.y + drag.offset.y },
          transform
        )
      );
      setDraggedPoint(imagePoint);
      if (drag.handle.kind === "QUAD") {
        onQuadChange?.(
          quad.map((p, index) => (index === drag.handle.index ? imagePoint : p))
        );
      } else {
        onPointsChange?.(
          points.map((p, index) =>
            index === drag.handle.index ? imagePoint : p
          )
        );
      }
      return;
    }

    if (drag.aim && transform) {
      const imagePoint = clampToImage(
        previewToImage(
          { x: point.x, y: Math.max(1, point.y - AIM_OFFSET) },
          transform
        )
      );
      setDraggedPoint(imagePoint);
      onPendingPointChange(imagePoint);
      return;
    }

    setPanning(true);
    setViewport({
      ...drag.viewport,
      x: drag.viewport.x + dx,
      y: drag.viewport.y + dy,
    });
  }

  function handlePointerUp(e) {
    const wasPinching = Boolean(pinchRef.current);
    pointersRef.current.delete(e.pointerId);
    if (wasPinching) {
      // the pinch ends with its first lifted finger, never a click
      if (pointersRef.current.size === 0) {
        pinchRef.current = null;
        setPanning(false);
      }
      return;
    }

    const drag = dragRef.current;
    dragRef.current = null;
    setPanning(false);
    setDraggedPoint(null);
    if (!drag || drag.moved || drag.handle) return;
    if (e.type === "pointercancel" || !picking || !transform) return;

    const point = previewToImage(getLocalPoint(e), transform);
    const isInImage =
      point.x >= 0 &&
      point.y >= 0 &&
      point.x <= imageSize.width &&
      point.y <= imageSize.height;
    if (!isInImage) return;

    if (drag.aim) onPendingPointChange(point);
    else onPointsChange?.(points.length >= 2 ? [point] : [...points, point]);
  }

  function handlePointerLeave() {
    setCursor(null);
  }

  function handleReset() {
    setViewport(INITIAL_VIEWPORT);
  }

  // render

  function renderHandle(point, key, radius = 6) {
    return (
      <g key={key}>
        <circle
          cx={point.x}
          cy={point.y}
          r={radius}
          fill="rgba(255, 255, 255, 0.35)"
          stroke="white"
          strokeWidth={3}
        />
        <circle
          cx={point.x}
          cy={point.y}
          r={radius}
          fill="none"
          stroke={markerColor}
          strokeWidth={1.5}
        />
        <circle cx={point.x} cy={point.y} r={1.5} fill={markerColor} />
      </g>
    );
  }

  // Lines of the overlay (quad, its dashed prolongations, picked segment):
  // shared by the viewport and by the loupe, which mirrors them zoomed.
  function renderOverlayLines() {
    return (
      <>
        {previewQuad && (
          <>
            {quadExtensions.map((line, index) => (
              <g key={`extension-${index}`}>
                <line
                  {...line}
                  stroke="white"
                  strokeOpacity={0.7}
                  strokeWidth={3}
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  {...line}
                  stroke={markerColor}
                  strokeWidth={1.5}
                  strokeDasharray="6 5"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
            <polygon
              points={previewQuad.map((p) => `${p.x},${p.y}`).join(" ")}
              fill={markerColor}
              fillOpacity={0.12}
              stroke="white"
              strokeWidth={4}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            <polygon
              points={previewQuad.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke={markerColor}
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
        {previewPoints.length === 2 && (
          <line
            x1={previewPoints[0].x}
            y1={previewPoints[0].y}
            x2={previewPoints[1].x}
            y2={previewPoints[1].y}
            stroke={markerColor}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {rubberBandEnd && (
          <line
            x1={previewPoints[0].x}
            y1={previewPoints[0].y}
            x2={rubberBandEnd.x}
            y2={rubberBandEnd.y}
            stroke={markerColor}
            // a pending point draws the segment, a mouse only previews it
            strokeWidth={previewPending ? 2 : 1.5}
            strokeDasharray={previewPending ? undefined : "6 4"}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </>
    );
  }

  // the loupe sits in the top corner away from the dragged handle
  const draggedPreview = draggedPoint && transform && toPreview(draggedPoint);
  const loupeOnRight = draggedPreview && draggedPreview.x < size.width / 2;
  const loupeScale = transform ? transform.scale * LOUPE_ZOOM : 1;
  const loupeSpan = LOUPE_SIZE / LOUPE_ZOOM;

  return (
    <Box
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      sx={{
        position: "relative",
        width: 1,
        height: 1,
        overflow: "hidden",
        bgcolor: "background.default",
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
        cursor: panning ? "grabbing" : picking ? "crosshair" : "grab",
      }}
    >
      {url && (
        <Box
          component="img"
          key={url}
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
        {renderOverlayLines()}
        {previewQuad && (
          <>
            {previewQuad.map((point, index) =>
              renderHandle(point, `quad-${index}`, 11)
            )}
          </>
        )}
        {previewPending && (
          <g transform={`translate(${previewPending.x} ${previewPending.y})`}>
            <Box
              component="g"
              fill="none"
              stroke={PENDING_POINT_COLOR}
              strokeWidth={2.5}
              strokeLinecap="round"
              sx={pendingPointSx}
            >
              {/* dark halo: the green stays readable on a light image */}
              <circle r={12} stroke="rgba(0, 0, 0, 0.55)" strokeWidth={5} />
              <circle r={12} />
              <line x1={-22} y1={0} x2={-6} y2={0} />
              <line x1={6} y1={0} x2={22} y2={0} />
              <line x1={0} y1={-22} x2={0} y2={-6} />
              <line x1={0} y1={6} x2={0} y2={22} />
              <circle r={2} fill={PENDING_POINT_COLOR} stroke="none" />
            </Box>
          </g>
        )}
        {previewPoints.map((point, index) => renderHandle(point, index))}
      </Box>

      {draggedPreview && (
        <Box
          sx={{
            position: "absolute",
            top: 8,
            ...(loupeOnRight ? { right: 8 } : { left: 8 }),
            width: LOUPE_SIZE,
            height: LOUPE_SIZE,
            borderRadius: "50%",
            border: "3px solid white",
            boxShadow: 4,
            overflow: "hidden",
            pointerEvents: "none",
            bgcolor: "background.default",
            backgroundImage: `url(${url})`,
            backgroundRepeat: "no-repeat",
            backgroundSize: `${imageSize.width * loupeScale}px ${
              imageSize.height * loupeScale
            }px`,
            backgroundPosition: `${
              LOUPE_SIZE / 2 - draggedPoint.x * loupeScale
            }px ${LOUPE_SIZE / 2 - draggedPoint.y * loupeScale}px`,
            // crosshair on the aimed pixel
            "&::before, &::after": {
              content: '""',
              position: "absolute",
              bgcolor: markerColor,
              zIndex: 1,
            },
            "&::before": {
              left: "50%",
              top: "25%",
              width: "1.5px",
              height: "50%",
              transform: "translateX(-50%)",
            },
            "&::after": {
              top: "50%",
              left: "25%",
              height: "1.5px",
              width: "50%",
              transform: "translateY(-50%)",
            },
          }}
        >
          {/* live overlay under the finger, like the map editor loupe */}
          <Box
            component="svg"
            viewBox={`${draggedPreview.x - loupeSpan / 2} ${
              draggedPreview.y - loupeSpan / 2
            } ${loupeSpan} ${loupeSpan}`}
            sx={{ position: "absolute", inset: 0, width: 1, height: 1 }}
          >
            {renderOverlayLines()}
          </Box>
        </Box>
      )}

      <Tooltip title={resetS}>
        <IconButton
          onClick={handleReset}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label={resetS}
          sx={{
            position: "absolute",
            right: 8,
            bottom: 8,
            width: 40,
            height: 40,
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
