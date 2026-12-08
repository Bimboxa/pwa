import { useEffect, useMemo, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { selectSelectedItems } from "Features/selection/selectionSlice";
import {
  setElevationViewPinned,
  setLastPreviewBaseMapId,
  toggleTraceFlipped,
} from "../baseMapTracesSlice";

import {
  selectCaptureFramingActive,
  selectEffectiveViewerKey,
} from "Features/viewers/utils/effectiveViewerKey";

import {
  Box,
  Checkbox,
  IconButton,
  Paper,
  Switch,
  ToggleButton,
  Tooltip,
  Typography,
} from "@mui/material";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import CloseIcon from "@mui/icons-material/Close";
import FlipIcon from "@mui/icons-material/Flip";
import StraightenIcon from "@mui/icons-material/Straighten";

import FieldAnnotationHeight from "Features/annotations/components/FieldAnnotationHeight";
import ScaleFigureSectionViewer from "Features/scaleFigure/components/ScaleFigureSectionViewer";
import PanelResizeHandle from "Features/layout/components/PanelResizeHandle";

import usePanelDrag from "Features/layout/hooks/usePanelDrag";
import usePanelResize from "Features/layout/hooks/usePanelResize";

import useAnnotationsCountByBaseMapId from "Features/annotations/hooks/useAnnotationsCountByBaseMapId";
import { useTraceHover } from "../services/traceHoverStore";
import getVisibleTraceRange from "../utils/getVisibleTraceRange";
import getTraceAnnotationFootprints from "../utils/getTraceAnnotationFootprints";
import baseMapNormalizedToWorld from "Features/baseMaps/js/baseMapNormalizedToWorld";
import { OFFSET_ZONE_COLOR } from "Features/offsetZones/utils/offsetZonePredicates";
import { matchesActiveViewerKey } from "Features/viewers/utils/threedViewerKeys";

const DEFAULT_WIDTH = 420;
const DEFAULT_HEIGHT = 320;

// Kept across sessions (localStorage): both locks are a preference of the
// user, the altitude Z belongs to each base map.
const STORAGE_KEY = "baseMapTracePreview";

function readStored() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
  } catch {
    return {};
  }
}

function writeStored(patch) {
  try {
    const next = { ...readStored(), ...patch };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable: the values stay for the session only
  }
}

// Count badge of the header (same look as the base maps list): filled when
// its annotations are shown.
function CountChip({ count, on, title, onToggle }) {
  return (
    <Tooltip title={title} disableInteractive>
      <Box
        role="button"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={onToggle}
        sx={{
          minWidth: 24,
          px: 0.75,
          py: 0.125,
          borderRadius: "8px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          bgcolor: on ? "secondary.main" : "transparent",
          border: "1px solid",
          borderColor: on ? "transparent" : "divider",
          cursor: "pointer",
        }}
      >
        <Typography
          variant="caption"
          sx={{
            fontWeight: 600,
            lineHeight: 1.4,
            fontFamily: "monospace",
            color: on ? "secondary.contrastText" : "text.disabled",
          }}
        >
          {count}
        </Typography>
      </Box>
    </Tooltip>
  );
}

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
// « Zoom » switch: the zoom follows the 2D editor — the part of the trace
// shown on screen spans the width of the preview. « Z » field + checkbox:
// the view stays centred on that altitude (m), drawn as a dashed red line.
// « Cote »: temporary two-click dimension (same viewer and tool as the
// section view of the scale figure). Two count badges, toggled apart:
// - next to the name, the annotations of the previewed base map itself,
//   drawn on its image;
// - on the right, the annotations of the HOST base map (the plan the trace
//   is drawn on), whose footprints are projected on the image
//   (getTraceAnnotationFootprints).
// Shown while a trace is selected, or kept on the last one by the « Vue de
// l'élévation » command (pinned, with a close button): the annotations
// selected in the editor are then highlighted on the image, even with the
// host badge off.
// Over the image the pointer is a crosshair and the bottom band reads its
// altitude live (« Z = … m »).
// One instance per editor (`viewerKey`), only the displayed one renders.
export default function PopperBaseMapTracePreview({
  traces,
  annotations,
  hostBaseMap,
  viewerKey = null,
}) {
  const dispatch = useDispatch();

  // strings

  const flipS = "Retourner la vue (S)";
  const measureS = "Prendre une cote";
  const closeS = "Fermer la vue de l'élévation";
  const showAnnotationsS = "Projeter les annotations du plan";
  const hideAnnotationsS = "Masquer les annotations du plan";
  const showOwnAnnotationsS = "Afficher les annotations de l'élévation";
  const hideOwnAnnotationsS = "Masquer les annotations de l'élévation";
  const zoomS = "Zoom";
  const zoomLockS =
    "Zoom verrouillé : la partie du trait visible à l'écran occupe la largeur de la fenêtre";
  const zoomX2S =
    "Zoom x2 : comme si l'écran était deux fois plus petit, autour de son centre";
  const zLockS = "Centrer la vue sur cette altitude";

  // data

  const selectedItems = useSelector(selectSelectedItems);
  const activeViewerKey = useSelector(selectEffectiveViewerKey);
  const captureFramingActive = useSelector(selectCaptureFramingActive);
  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const hover = useTraceHover();
  const annotationsCountByBaseMapId = useAnnotationsCountByBaseMapId({
    allFamilies: true,
  });

  const shouldShow = viewerKey
    ? matchesActiveViewerKey(viewerKey, activeViewerKey)
    : activeViewerKey === "MAP";
  const selectedId =
    selectedItems.length === 1 && selectedItems[0].type === "BASE_MAP"
      ? selectedItems[0].id
      : null;
  const pinned = useSelector((s) => s.baseMapTraces.elevationViewPinned);
  const lastPreviewBaseMapId = useSelector(
    (s) => s.baseMapTraces.lastPreviewBaseMapId
  );
  const selectedEntry = selectedId
    ? (traces?.find((t) => t.baseMap.id === selectedId) ?? null)
    : null;
  // Pinned (« Vue de l'élévation »): the last previewed base map stays,
  // else the first trace of the editor.
  const pinnedEntry = pinned
    ? (traces?.find((t) => t.baseMap.id === lastPreviewBaseMapId) ??
      traces?.[0] ??
      null)
    : null;
  const entry =
    shouldShow && !captureFramingActive ? (selectedEntry ?? pinnedEntry) : null;
  const selectedEntryId = shouldShow
    ? (selectedEntry?.baseMap.id ?? null)
    : null;
  const baseMap = entry?.baseMap ?? null;
  const baseMapId = baseMap?.id ?? null;
  const imageSize = baseMap?.getImageSize?.();
  const width = imageSize?.width;
  const height = imageSize?.height;

  // state

  const viewportRef = useRef(null);
  const altitudeRef = useRef(null);
  const [stored, setStored] = useState(readStored);
  const [measuring, setMeasuring] = useState(false);
  const annotationsOn = Boolean(stored.annotationsOn);
  const ownAnnotationsOn = Boolean(stored.ownAnnotationsOn);
  const zoomLocked = Boolean(stored.zoomLocked);
  const zoomX2 = Boolean(stored.zoomX2);
  const zLocked = Boolean(stored.zLocked);
  const storedZ = stored.zByBaseMapId?.[baseMapId];
  const z = typeof storedZ === "number" ? storedZ : 0;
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
  const hostAnnotations = useMemo(
    () =>
      (annotations ?? []).filter(
        (a) => !a.isBaseMapAnnotation && !a.isOffsetZone && a.points?.length
      ),
    [annotations]
  );
  const annotationsCount = hostAnnotations.length;
  const ownAnnotationsCount = annotationsCountByBaseMapId[baseMapId] ?? 0;
  const hoverX = hover && hover.baseMapId === baseMapId ? hover.x : null;

  // Altitude Z (world, m) → y of the image (px): the image rows of a
  // vertical base map are levels.
  const zY = useMemo(() => {
    if (!baseMap || !height || typeof z !== "number") return null;
    const top = baseMapNormalizedToWorld({ x: 0.5, y: 0 }, baseMap);
    const bottom = baseMapNormalizedToWorld({ x: 0.5, y: 1 }, baseMap);
    if (!top || !bottom || top.y === bottom.y) return null;
    return ((z - top.y) / (bottom.y - top.y)) * height;
    // `entry.signature`: the pose of the base map
  }, [baseMap, entry?.signature, height, z]);
  const selectedIds = useMemo(
    () => new Set(selectedItems.flatMap((i) => [i.id, i.nodeId])),
    [selectedItems]
  );
  const footprints = useMemo(() => {
    if (!entry || !hostBaseMap) return [];
    // chip off: only the annotations selected in the editor
    const shown = annotationsOn
      ? hostAnnotations
      : hostAnnotations.filter((a) => selectedIds.has(a.id));
    if (!shown.length) return [];
    const top = baseMapNormalizedToWorld({ x: 0.5, y: 0 }, baseMap);
    const bottom = baseMapNormalizedToWorld({ x: 0.5, y: 1 }, baseMap);
    const host = baseMapNormalizedToWorld({ x: 0.5, y: 0.5 }, hostBaseMap);
    const list = getTraceAnnotationFootprints({
      annotations: shown,
      trace: entry.trace,
      imageSize: { width, height },
      hostAltitude: host?.y,
      topAltitude: top?.y,
      bottomAltitude: bottom?.y,
    });
    // selected ones drawn last, on top
    return list
      .map((f) => ({ ...f, selected: selectedIds.has(f.id) }))
      .sort((p, q) => Number(p.selected) - Number(q.selected));
  }, [
    annotationsOn,
    entry,
    hostBaseMap,
    baseMap,
    hostAnnotations,
    selectedIds,
    width,
    height,
  ]);
  const lockedZY = zLocked && Number.isFinite(zY) ? zY : null;

  // Locks: the camera of the 2D editor moves without React, so the camera
  // of the preview is re-derived on every animation frame.
  useEffect(() => {
    if (!baseMapId || !width || (!zoomLocked && lockedZY == null)) {
      return undefined;
    }
    let raf;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const vp = viewportRef.current;
      const { width: vw, height: vh } = vp?.getViewportSize?.() ?? {};
      const cam = vp?.getCameraMatrix?.();
      if (!vw || !vh || !cam) return;
      const next = { ...cam };
      // « x2 »: as if the screen were half as large, around its centre
      const range = zoomLocked
        ? getVisibleTraceRange(baseMapId, { screenScale: zoomX2 ? 0.5 : 1 })
        : null;
      if (range) {
        next.k = vw / ((range.t1 - range.t0) * width);
        next.x = -(flipped ? 1 - range.t1 : range.t0) * width * next.k;
      }
      // keep the level at mid-height: Z when locked, else the current one
      const centerY = lockedZY ?? (vh / 2 - cam.y) / cam.k;
      next.y = vh / 2 - centerY * next.k;
      if (
        Math.abs(next.x - cam.x) > 0.01 ||
        Math.abs(next.y - cam.y) > 0.01 ||
        Math.abs(next.k / cam.k - 1) > 1e-6
      ) {
        vp.setCameraMatrix(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [baseMapId, width, zoomLocked, zoomX2, lockedZY, flipped]);

  // The selected trace is the one the pinned view keeps.
  useEffect(() => {
    if (selectedEntryId) dispatch(setLastPreviewBaseMapId(selectedEntryId));
  }, [selectedEntryId, dispatch]);

  // handlers

  const updateStored = (patch) => {
    writeStored(patch);
    setStored((prev) => ({ ...prev, ...patch }));
  };
  const setZoomLocked = (value) => updateStored({ zoomLocked: value });
  const setZLocked = (value) => updateStored({ zLocked: value });
  const setZ = (value) =>
    updateStored({
      zByBaseMapId: { ...readStored().zByBaseMapId, [baseMapId]: value },
    });

  // Live altitude of the pointer, written straight in the bottom band (no
  // render per mouse move).
  const handleViewerMouseMove = (e) => {
    const node = altitudeRef.current;
    if (!node) return;
    const world = viewportRef.current?.screenToWorld?.(e.clientX, e.clientY);
    const top = baseMapNormalizedToWorld({ x: 0.5, y: 0 }, baseMap);
    const bottom = baseMapNormalizedToWorld({ x: 0.5, y: 1 }, baseMap);
    if (!world || !top || !bottom || !height) {
      node.textContent = "";
      return;
    }
    const altitude = top.y + (world.y / height) * (bottom.y - top.y);
    node.textContent = `Z = ${altitude.toFixed(2)} m`;
  };
  const handleViewerMouseLeave = () => {
    if (altitudeRef.current) altitudeRef.current.textContent = "";
  };

  const flipRef = useRef(null);
  flipRef.current = () => {
    if (baseMapId) dispatch(toggleTraceFlipped(baseMapId));
  };

  // Hotkey S while the preview is shown (not while typing or drawing).
  // (only while the trace itself is selected: S is a drawing hotkey too)
  const hotkeyEnabled =
    Boolean(entry) && Boolean(selectedEntryId) && !enabledDrawingMode;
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
          sx={{ fontWeight: 600, color: "panel.textPrimary", minWidth: 0 }}
        >
          {baseMap.name}
        </Typography>
        <CountChip
          count={ownAnnotationsCount}
          on={ownAnnotationsOn}
          title={ownAnnotationsOn ? hideOwnAnnotationsS : showOwnAnnotationsS}
          onToggle={() => updateStored({ ownAnnotationsOn: !ownAnnotationsOn })}
        />
        <Box sx={{ flex: 1 }} />
        <Box
          onMouseDown={(e) => e.stopPropagation()}
          sx={{ display: "flex", alignItems: "center", cursor: "default" }}
        >
          <Tooltip title={zoomLockS} arrow>
            <Box sx={{ display: "flex", alignItems: "center" }}>
              <Typography variant="body2" color="text.secondary">
                {zoomS}
              </Typography>
              <Switch
                size="small"
                checked={zoomLocked}
                onChange={(e) => setZoomLocked(e.target.checked)}
              />
            </Box>
          </Tooltip>
          <Tooltip title={zoomX2S} arrow>
            <span>
              <ToggleButton
                value="x2"
                size="small"
                selected={zoomX2}
                disabled={!zoomLocked}
                onChange={() => updateStored({ zoomX2: !zoomX2 })}
                sx={{ px: 0.5, py: 0, lineHeight: 1.6, textTransform: "none" }}
              >
                x2
              </ToggleButton>
            </span>
          </Tooltip>
          <FieldAnnotationHeight
            annotation={{ id: baseMapId, z }}
            field="z"
            label="Z"
            onChange={(next) => setZ(next.z ?? 0)}
          />
          <Tooltip title={zLockS} arrow>
            <Checkbox
              size="small"
              checked={zLocked}
              onChange={(e) => setZLocked(e.target.checked)}
              sx={{ p: 0.5 }}
            />
          </Tooltip>
        </Box>
        <CountChip
          count={annotationsCount}
          on={annotationsOn}
          title={annotationsOn ? hideAnnotationsS : showAnnotationsS}
          onToggle={() => updateStored({ annotationsOn: !annotationsOn })}
        />
        <Tooltip title={measureS} arrow>
          <IconButton
            size="small"
            color={measuring ? "primary" : "default"}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => setMeasuring((m) => !m)}
          >
            <StraightenIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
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
        {pinned && (
          <Tooltip title={closeS} arrow>
            <IconButton
              size="small"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => dispatch(setElevationViewPinned(false))}
            >
              <CloseIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {/* Image of the base map, local pan / zoom, temporary dimension */}
      <Box
        onMouseMove={handleViewerMouseMove}
        onMouseLeave={handleViewerMouseLeave}
        sx={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          // the viewport sets its own cursors: force the crosshair on it
          "&, & svg, & svg *": { cursor: "crosshair !important" },
        }}
      >
        <ScaleFigureSectionViewer
          key={baseMapId}
          baseMapId={baseMapId}
          mirrored={flipped}
          measuring={measuring}
          viewportRef={viewportRef}
          showAnnotations={ownAnnotationsOn}
        >
          {/* annotations of the host plan, projected on the elevation.
            The stroke keeps a flat one (no height) visible. */}
          {footprints.map((f) => (
            <rect
              key={f.id}
              x={f.x}
              y={f.y}
              width={f.width}
              height={f.height}
              fill={f.color ?? OFFSET_ZONE_COLOR}
              fillOpacity={f.selected ? 0.7 : 0.35}
              stroke={f.selected ? "#000" : (f.color ?? OFFSET_ZONE_COLOR)}
              strokeWidth={f.selected ? 3 : 2}
              vectorEffect="non-scaling-stroke"
              style={{ pointerEvents: "none" }}
            />
          ))}
          {/* locked altitude: the level the view is centred on */}
          {lockedZY != null && width && (
            <line
              x1={-width * 10}
              y1={lockedZY}
              x2={width * 11}
              y2={lockedZY}
              stroke={OFFSET_ZONE_COLOR}
              strokeWidth={1}
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
              style={{ pointerEvents: "none" }}
            />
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
        </ScaleFigureSectionViewer>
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
        {/* live altitude under the pointer (text set by the mouse move) */}
        <Typography
          ref={altitudeRef}
          variant="caption"
          sx={{
            position: "absolute",
            right: 8,
            top: 0,
            lineHeight: "20px",
            fontFamily: "monospace",
            color: "panel.textPrimary",
            pointerEvents: "none",
          }}
        />
        <PanelResizeHandle
          onMouseDown={handleResizeMouseDown}
          onDoubleClick={resetSize}
          corner="bottom-left"
        />
      </Box>
    </Paper>
  );
}
