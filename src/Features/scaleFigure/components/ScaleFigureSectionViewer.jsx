import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Box, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";

import MapEditorViewport from "Features/mapEditorGeneric/components/MapEditorViewport";
import NodeSvgImage from "Features/mapEditorGeneric/components/NodeSvgImage";
import NodeAnnotationStatic from "Features/mapEditorGeneric/components/NodeAnnotationStatic";

import useBaseMap from "Features/baseMaps/hooks/useBaseMap";
import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";

import formatCoteLength from "Features/threedDimensions/utils/formatCoteLength";

const MEASURE_COLOR = "#ff3d00";
// Half length of the crosshair lines, in image px: far beyond any viewport.
const CROSSHAIR_REACH = 1e6;

// Shift: the second point is kept on the horizontal / vertical of the first
// one (the dominant direction of the move).
function constrainToAxis(start, point) {
  if (!start || !point) return point;
  const dx = Math.abs(point.x - start.x);
  const dy = Math.abs(point.y - start.y);
  return dx >= dy ? { x: point.x, y: start.y } : { x: start.x, y: point.y };
}

// Viewer of the section view of the scale figure
// (PopperScaleFigureSectionView): ONE VERTICAL base map + its annotations in
// a local pan / zoom viewport — same building blocks as
// ElevationBaseMapViewer.
// - mirrored: the figure stands behind the plane, the content is shown
//   mirrored about the vertical axis (seen from behind).
// - figureNorm: the figure projected on the image (normalized), drawn as a
//   vertical line with a tick at its feet.
// - measuring: two clicks take a temporary dimension (nothing is stored); a
//   third click starts a new one, Escape clears it. The points live in the
//   displayed frame (after the mirror — lengths are the same either way).
//   The pointer is a crosshair whose two lines run across the whole viewer;
//   Shift keeps the second point on the horizontal / vertical of the first.
// Remounted (key) by the popper on refresh: the fit and the measure reset.
// Also the viewer of the base map trace preview
// (Features/baseMapTraces/PopperBaseMapTracePreview), which drives the camera
// (`viewportRef`), hides the annotations (`showAnnotations`) and draws its
// own marks on the image (`children`, in image px, mirrored with it) and
// may run its own pointer tool (`onImageClick` / `onImageMouseMove`: the
// point in IMAGE px, i.e. before the mirror, + the mouse event).
export default function ScaleFigureSectionViewer({
  baseMapId,
  mirrored,
  figureNorm,
  measuring,
  viewportRef: viewportRefProp,
  showAnnotations = true,
  onImageClick,
  onImageMouseMove,
  children,
}) {
  const theme = useTheme();
  const ownViewportRef = useRef(null);
  const viewportRef = viewportRefProp ?? ownViewportRef;

  // strings

  const firstPointS = "Cliquez le premier point";
  const secondPointS = "Cliquez le second point";

  // data

  const baseMap = useBaseMap({ id: baseMapId });

  const rawAnnotations = useAnnotationsV2({
    enabled: Boolean(baseMapId) && showAnnotations,
    filterByBaseMapId: baseMapId,
    sortByOrderIndex: true,
    hideBaseMapAnnotations: true,
  });

  const imageUrl = baseMap?.getUrl?.();
  const imageSize = baseMap?.getImageSize?.();
  const meterByPx = baseMap?.getMeterByPx?.();
  const width = imageSize?.width;
  const height = imageSize?.height;

  // state

  const [points, setPoints] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [shift, setShift] = useState(false);

  // helpers

  const annotationNodes = useMemo(
    () =>
      (showAnnotations ? (rawAnnotations ?? []) : [])
        .filter(
          (a) =>
            a.type !== "TEXT" &&
            a.type !== "LABEL" &&
            a.type !== "FREE_TEXT" &&
            a.type !== "TABLE"
        )
        .map((annotation) => (
          <NodeAnnotationStatic
            key={annotation.id}
            annotation={annotation}
            baseMapMeterByPx={meterByPx}
            // world = image pixels, the camera group already injects
            // --map-zoom (see ElevationBaseMapViewer)
            containerK={1}
          />
        )),
    [rawAnnotations, meterByPx, showAnnotations]
  );

  const start = measuring ? (points[0] ?? null) : null;
  // Where the next click lands: the pointer, constrained while the second
  // point is being placed with Shift down.
  const aim = !measuring
    ? null
    : points.length === 1 && shift
      ? constrainToAxis(points[0], cursor)
      : cursor;
  const end = measuring ? (points[1] ?? (start ? aim : null)) : null;
  const lengthM =
    points.length === 2 && meterByPx
      ? Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y) *
        meterByPx
      : null;
  const hintS = !measuring
    ? null
    : lengthM != null
      ? formatCoteLength({ meters: lengthM })
      : points.length === 1
        ? secondPointS
        : firstPointS;

  // Fit the image in the viewport once its size is known.
  useEffect(() => {
    if (!width || !height) return undefined;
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

  // Leaving the measure mode drops the dimension.
  useEffect(() => {
    if (!measuring) {
      setPoints([]);
      setCursor(null);
    }
  }, [measuring]);

  // Shift state, followed even when the pointer does not move.
  useEffect(() => {
    if (!measuring) return undefined;
    const onKey = (e) => setShift(e.shiftKey);
    const onBlur = () => setShift(false);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      window.removeEventListener("blur", onBlur);
      setShift(false);
    };
  }, [measuring]);

  // Escape clears the dimension being taken.
  const hasPoints = measuring && points.length > 0;
  useEffect(() => {
    if (!hasPoints) return undefined;
    function onKeyDown(e) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setPoints([]);
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [hasPoints]);

  // handlers

  // Displayed frame (after the mirror) → image px.
  const toImagePoint = useCallback(
    (worldPos) => ({
      x: mirrored && width ? width - worldPos.x : worldPos.x,
      y: worldPos.y,
    }),
    [mirrored, width]
  );

  const handleWorldClick = useCallback(
    ({ worldPos, event }) => {
      if (!worldPos) return;
      onImageClick?.({ point: toImagePoint(worldPos), event });
      if (!measuring) return;
      const point = { x: worldPos.x, y: worldPos.y };
      setPoints((prev) =>
        prev.length === 1
          ? [prev[0], event?.shiftKey ? constrainToAxis(prev[0], point) : point]
          : [point]
      );
    },
    [measuring, onImageClick, toImagePoint]
  );

  const handleWorldMouseMove = useCallback(
    ({ worldPos, event }) => {
      if (!worldPos) return;
      onImageMouseMove?.({ point: toImagePoint(worldPos), event });
      if (!measuring) return;
      setCursor({ x: worldPos.x, y: worldPos.y });
      if (event) setShift(Boolean(event.shiftKey));
    },
    [measuring, onImageMouseMove, toImagePoint]
  );

  // render

  const showFigure =
    figureNorm && width && height && figureNorm.x >= 0 && figureNorm.x <= 1;

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        position: "relative",
        bgcolor: "background.default",
        // the viewport sets its own cursors: force the crosshair on it
        ...(measuring && {
          "&, & svg, & svg *": { cursor: "crosshair !important" },
        }),
      }}
      onMouseLeave={() => setCursor(null)}
    >
      <MapEditorViewport
        ref={viewportRef}
        onWorldClick={handleWorldClick}
        onWorldMouseMove={handleWorldMouseMove}
      >
        {/* mirrored: seen from behind, flipped about the vertical axis */}
        <g
          transform={
            mirrored && width
              ? `translate(${width}, 0) scale(-1, 1)`
              : undefined
          }
        >
          {imageUrl && width && height && (
            <NodeSvgImage src={imageUrl} width={width} height={height} />
          )}
          {annotationNodes}
          {children}
          {/* where the figure stands: vertical line + tick at its feet */}
          {showFigure && (
            <g style={{ pointerEvents: "none" }}>
              <line
                x1={figureNorm.x * width}
                y1={0}
                x2={figureNorm.x * width}
                y2={height}
                stroke={theme.palette.secondary.main}
                strokeWidth={1}
                strokeDasharray="6 4"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={figureNorm.x * width}
                y1={figureNorm.y * height}
                x2={figureNorm.x * width}
                y2={figureNorm.y * height}
                stroke={theme.palette.secondary.main}
                strokeWidth={9}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )}
        </g>

        {/* temporary dimension, in the displayed frame. Zero-length lines
            with round caps = dots of a fixed screen size. */}
        {/* crosshair: two lines across the whole viewer, through the point
            the next click takes */}
        {aim && (
          <g style={{ pointerEvents: "none" }}>
            <line
              x1={aim.x - CROSSHAIR_REACH}
              y1={aim.y}
              x2={aim.x + CROSSHAIR_REACH}
              y2={aim.y}
              stroke={MEASURE_COLOR}
              strokeWidth={1}
              strokeOpacity={0.6}
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={aim.x}
              y1={aim.y - CROSSHAIR_REACH}
              x2={aim.x}
              y2={aim.y + CROSSHAIR_REACH}
              stroke={MEASURE_COLOR}
              strokeWidth={1}
              strokeOpacity={0.6}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )}
        {start && (
          <g style={{ pointerEvents: "none" }}>
            {end && (
              <line
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                stroke={MEASURE_COLOR}
                strokeWidth={1.5}
                strokeDasharray={points.length === 2 ? undefined : "5 4"}
                vectorEffect="non-scaling-stroke"
              />
            )}
            {[start, points[1]].filter(Boolean).map((p, index) => (
              <line
                key={index}
                x1={p.x}
                y1={p.y}
                x2={p.x}
                y2={p.y}
                stroke={MEASURE_COLOR}
                strokeWidth={7}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        )}
      </MapEditorViewport>

      {hintS && (
        <Box
          sx={{
            position: "absolute",
            left: 8,
            bottom: 8,
            px: 1,
            py: 0.25,
            borderRadius: 1,
            bgcolor: lengthM != null ? MEASURE_COLOR : "rgba(0,0,0,0.6)",
            color: "common.white",
            pointerEvents: "none",
          }}
        >
          <Typography
            variant={lengthM != null ? "body2" : "caption"}
            sx={{ fontWeight: lengthM != null ? 700 : 400 }}
          >
            {hintS}
          </Typography>
        </Box>
      )}
    </Box>
  );
}
