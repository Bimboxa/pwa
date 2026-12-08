import { useEffect, useMemo, useRef, useState } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";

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
  Menu,
  MenuItem,
  Paper,
  Switch,
  ToggleButton,
  Tooltip,
  Typography,
} from "@mui/material";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import CloseIcon from "@mui/icons-material/Close";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import FlipIcon from "@mui/icons-material/Flip";
import StraightenIcon from "@mui/icons-material/Straighten";
import OpenWithIcon from "@mui/icons-material/OpenWith";
import CropSquareIcon from "@mui/icons-material/CropSquare";

import FieldAnnotationHeight from "Features/annotations/components/FieldAnnotationHeight";
import ScaleFigureSectionViewer from "Features/scaleFigure/components/ScaleFigureSectionViewer";
import PanelResizeHandle from "Features/layout/components/PanelResizeHandle";

import usePanelDrag from "Features/layout/hooks/usePanelDrag";
import usePanelResize from "Features/layout/hooks/usePanelResize";

import useAnnotationsCountByBaseMapId from "Features/annotations/hooks/useAnnotationsCountByBaseMapId";
import useCreateAnnotation from "Features/annotations/hooks/useCreateAnnotation";
import useAnnotationPermissions from "Features/mapEditor/hooks/useAnnotationPermissions";
import commitAnnotationsTransform2d from "Features/annotationTransform/services/commitAnnotationsTransform2d";
import { isTransformable2dType } from "Features/annotationTransform/utils/transform2dTypes";
import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";
import { useTraceHover } from "../services/traceHoverStore";
import getVisibleTraceRange from "../utils/getVisibleTraceRange";
import getTraceAnnotationFootprints from "../utils/getTraceAnnotationFootprints";
import getPlanPolylineFromElevationRect from "../utils/getPlanPolylineFromElevationRect";
import createPlanPolylineFromElevationRectService, {
  PLAN_POLYLINE_DRAFT_KEY,
} from "../services/createPlanPolylineFromElevationRectService";
import {
  setSelectedItem,
  removeSelectedItem,
  toggleItemSelection,
} from "Features/selection/selectionSlice";
import buildAnnotationSelectionItem from "Features/annotations/utils/buildAnnotationSelectionItem";
import { setToaster } from "Features/layout/layoutSlice";
import baseMapNormalizedToWorld from "Features/baseMaps/js/baseMapNormalizedToWorld";
import { applyBaseMapMatrix } from "Features/baseMaps/js/getBaseMapToBaseMapPxMatrix";
import { OFFSET_ZONE_COLOR } from "Features/offsetZones/utils/offsetZonePredicates";
import { matchesActiveViewerKey } from "Features/viewers/utils/threedViewerKeys";

const DEFAULT_FOOTPRINT_DISTANCE = 5;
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

// « Déplacer »: reach (screen px) of the corners of a footprint, and how
// long the moved footprint is held while the write comes back.
const MOVE_SNAP_PX = 12;
const MOVE_COMMIT_FALLBACK_MS = 1500;
const MOVE_COLOR = "#ff3d00";
// screen px around a footprint still selecting it on a click
const SELECT_REACH_PX = 4;

// Shift: the destination is kept on the horizontal / vertical of the
// grabbed corner (the dominant direction of the move).
function constrainToAxis(start, point) {
  const dx = Math.abs(point.x - start.x);
  const dy = Math.abs(point.y - start.y);
  return dx >= dy ? { x: point.x, y: start.y } : { x: start.x, y: point.y };
}

// Corner of a footprint the nearest to `point`, within `reach` (image px).
function findNearestCorner(footprints, point, reach) {
  let best = null;
  let bestDist = reach;
  footprints.forEach((f) => {
    [f.x, f.x + f.width].forEach((x) => {
      [f.y, f.y + f.height].forEach((y) => {
        const dist = Math.hypot(x - point.x, y - point.y);
        if (dist <= bestDist) {
          bestDist = dist;
          best = { id: f.id, x, y };
        }
      });
    });
  });
  return best;
}

// Footprint under `point` (image px), `reach` widening the flat / thin ones.
// Several stacked: the smallest one, the one the others would hide.
function findFootprintAt(footprints, point, reach) {
  let best = null;
  let bestArea = Infinity;
  footprints.forEach((f) => {
    const inside =
      point.x >= f.x - reach &&
      point.x <= f.x + f.width + reach &&
      point.y >= f.y - reach &&
      point.y <= f.y + f.height + reach;
    if (!inside) return;
    const area = f.width * f.height;
    if (area < bestArea) {
      bestArea = area;
      best = f;
    }
  });
  return best;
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
// section view of the scale figure). « Déplacer »: two clicks move the
// footprint of an annotation of the host plan — the first one grabs it by
// one of its corners (snapped), the footprint then follows the pointer
// (Shift: horizontal / vertical only), the second one drops it. The move
// along the image is a translation of the annotation along the trace, the
// vertical one its `offsetZ` (commitAnnotationsTransform2d, one undo step).
// The host footprints are all shown while the tool is on. Escape drops the
// grab, then the tool. Two count badges, toggled apart:
// - next to the name, the annotations of the previewed base map itself,
//   drawn on its image;
// - on the right, the annotations of the HOST base map (the plan the trace
//   is drawn on), whose footprints are projected on the image
//   (getTraceAnnotationFootprints).
// Shown while a trace is selected, or kept on the last one by the « Vue de
// l'élévation » command (pinned, with a close button): the annotations
// selected in the editor are then highlighted on the image, even with the
// host badge off.
// `traces`: the VERTICAL base maps crossing a plan displayed in the editor
// (useBaseMapTracePreviewEntries) — whatever the eyes of the base maps list.
// The name in the header is a selector among them: picking one pins the
// view on it.
// `overlays` (useBaseMapOverlays): the annotations of the plans overlaid on
// the host with their annotations on (badge of the base maps list) are
// projected too, from the altitude of their own plan — shown only, neither
// selected nor moved from here.
// Over the image the pointer is a crosshair and the bottom band reads its
// altitude live (« Z = … m »).
// One instance per editor (`viewerKey`), only the displayed one renders.
export default function PopperBaseMapTracePreview({
  traces,
  annotations,
  overlays,
  hostBaseMap,
  viewerKey = null,
  readOnly = false,
}) {
  const dispatch = useDispatch();
  const store = useStore();

  // strings

  const flipS = "Retourner la vue (S)";
  const measureS = "Prendre une cote";
  const rectS =
    "Dessiner un rectangle : crée une ligne sur le plan, avec son offset et sa hauteur";
  const noScopeS = "Sélectionnez un scope pour dessiner";
  const footprintDistanceS =
    "Distance maximale à la ligne du plan (zones décalées comprises) des annotations projetées";
  const moveS = "Déplacer l'empreinte d'une annotation";
  const moveGrabS = "Cliquez un sommet de l'empreinte à déplacer";
  const moveDropS = "Cliquez la destination (Maj : horizontal / vertical)";
  const closeS = "Fermer la vue de l'élévation";
  const showAnnotationsS = "Projeter les annotations du plan";
  const pickBaseMapS = "Choisir l'élévation affichée";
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
  // else the first one crossing a displayed plan.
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
  const [menuAnchor, setMenuAnchor] = useState(null);
  // « Déplacer »: `moveHover` is the corner under the pointer ({ id, x, y },
  // image px), `grab` the footprint in hand: { id, corner, cursor, origin
  // (x / y of the footprint when grabbed), committing }.
  const [moving, setMoving] = useState(false);
  const [moveHover, setMoveHover] = useState(null);
  // « Rectangle »: two clicks on the image → a two-point line on the plan.
  // `rect` = { start, cursor, committing } in image px once started.
  const [drawingRect, setDrawingRect] = useState(false);
  const [rect, setRect] = useState(null);
  const createAnnotation = useCreateAnnotation();
  const [grab, setGrab] = useState(null);
  const { canEditAnnotation } = useAnnotationPermissions({ annotations });
  const annotationsOn = Boolean(stored.annotationsOn);
  const ownAnnotationsOn = Boolean(stored.ownAnnotationsOn);
  const zoomLocked = Boolean(stored.zoomLocked);
  const zoomX2 = Boolean(stored.zoomX2);
  // Reach (m) of the projected annotations, on both sides of the trace.
  const footprintDistance =
    typeof stored.footprintDistance === "number" &&
    stored.footprintDistance >= 0
      ? stored.footprintDistance
      : DEFAULT_FOOTPRINT_DISTANCE;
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
  // Annotations of the overlaid plans, brought to the px of the host.
  const overlayAnnotations = useMemo(() => {
    const result = [];
    (overlays ?? []).forEach((overlay) => {
      if (!overlay.showAnnotations || !overlay.annotations?.length) return;
      const foreignAltitude = baseMapNormalizedToWorld(
        { x: 0.5, y: 0.5 },
        overlay.baseMap
      )?.y;
      if (!Number.isFinite(foreignAltitude)) return;
      overlay.annotations.forEach((a) => {
        if (a.isBaseMapAnnotation || a.isOffsetZone || !a.points?.length) {
          return;
        }
        result.push({
          ...a,
          points: a.points.map((p) => applyBaseMapMatrix(overlay.matrix, p)),
          foreignAltitude,
        });
      });
    });
    return result;
  }, [overlays]);
  const annotationsCount = hostAnnotations.length + overlayAnnotations.length;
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
    const all = overlayAnnotations.length
      ? [...hostAnnotations, ...overlayAnnotations]
      : hostAnnotations;
    const shown =
      annotationsOn || moving ? all : all.filter((a) => selectedIds.has(a.id));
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
      maxDistance: footprintDistance,
      segments: entry.segments,
    });
    // selected ones drawn last, on top
    return list
      .map((f) => ({ ...f, selected: selectedIds.has(f.id) }))
      .sort((p, q) => Number(p.selected) - Number(q.selected));
  }, [
    annotationsOn,
    moving,
    entry,
    hostBaseMap,
    baseMap,
    hostAnnotations,
    overlayAnnotations,
    selectedIds,
    footprintDistance,
    width,
    height,
  ]);
  const lockedZY = zLocked && Number.isFinite(zY) ? zY : null;

  // « Déplacer »: the footprint in hand is drawn shifted until the moved
  // annotation comes back from the db (its footprint then leaves `origin`).
  const grabbedFootprint = grab
    ? (footprints.find((f) => f.id === grab.id) ?? null)
    : null;
  const grabHolds =
    Boolean(grabbedFootprint) &&
    grabbedFootprint.x === grab.origin.x &&
    grabbedFootprint.y === grab.origin.y;
  const grabOffset = grabHolds
    ? { x: grab.cursor.x - grab.corner.x, y: grab.cursor.y - grab.corner.y }
    : null;
  const grabCommitDone = Boolean(grab?.committing) && !grabHolds;
  useEffect(() => {
    if (grabCommitDone) setGrab(null);
  }, [grabCommitDone]);
  useEffect(() => {
    if (!grab?.committing) return undefined;
    const timer = setTimeout(() => setGrab(null), MOVE_COMMIT_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [grab?.committing]);
  // Another base map, or the tool left: nothing stays in hand.
  useEffect(() => {
    setGrab(null);
    setMoveHover(null);
  }, [baseMapId, moving]);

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

  // Selector of the header: the view is pinned on the picked base map (a
  // selected trace would keep the view on its own base map: it is dropped).
  const pickBaseMap = (id) => {
    setMenuAnchor(null);
    if (id === baseMapId) return;
    dispatch(setLastPreviewBaseMapId(id));
    dispatch(setElevationViewPinned(true));
    if (selectedId) dispatch(setSelectedItem(null));
  };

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

  // « Déplacer ». The viewport may call a handler of an older render: the
  // live values are read from a ref.
  const moveRef = useRef(null);
  moveRef.current = {
    moving,
    measuring,
    grab,
    footprints,
    hostAnnotations,
    annotations,
    trace: entry?.trace,
  };

  const rectRef = useRef(null);
  rectRef.current = rect;
  const rectToolRef = useRef(false);
  rectToolRef.current = drawingRect && !readOnly;

  const findMovableCorner = (point) => {
    const { footprints: list, hostAnnotations: hosts } = moveRef.current;
    const k = viewportRef.current?.getCameraMatrix?.()?.k;
    if (!(k > 0)) return null;
    const movable = list.filter((f) => {
      const annotation = hosts.find((a) => a.id === f.id);
      return (
        annotation &&
        !isForeignFootprintId(f.id) &&
        isTransformable2dType("MOVE", annotation.type) &&
        canEditAnnotation(f.id, { silent: true })
      );
    });
    return findNearestCorner(movable, point, MOVE_SNAP_PX / k);
  };

  const commitMove = async ({ id, corner, cursor }) => {
    const { trace, annotations: all } = moveRef.current;
    const annotation = all?.find((a) => a.id === id);
    const hostImageSize = hostBaseMap?.getImageSize?.();
    const top = baseMapNormalizedToWorld({ x: 0.5, y: 0 }, baseMap);
    const bottom = baseMapNormalizedToWorld({ x: 0.5, y: 1 }, baseMap);
    if (!annotation || !trace?.a || !hostImageSize || !top || !bottom) {
      setGrab(null);
      return;
    }
    // along the image = along the trace (host px); down the image = levels
    const dt = (cursor.x - corner.x) / width;
    const deltaPx = {
      x: dt * (trace.b.x - trace.a.x),
      y: dt * (trace.b.y - trace.a.y),
    };
    const deltaZ = ((cursor.y - corner.y) / height) * (bottom.y - top.y);
    try {
      await commitAnnotationsTransform2d({
        annotationIds: [id],
        allAnnotations: all,
        transform: { kind: "MOVE", deltaPx, deltaZ },
        imageSize: hostImageSize,
        meterByPx: hostBaseMap.getMeterByPx?.(),
        projectId: annotation.projectId ?? hostBaseMap.projectId,
        dispatch,
      });
    } catch (err) {
      console.error("[baseMapTraces] footprint move failed", err);
      setGrab(null);
    }
  };

  // One tool at a time (bottom toolbar).
  const setTool = (tool) => {
    setMeasuring(tool === "MEASURE");
    setMoving(tool === "MOVE");
    setDrawingRect(tool === "RECT");
    setGrab(null);
    setMoveHover(null);
    setRect(null);
  };

  const commitRect = async ({ start, cursor }) => {
    const state = store.getState();
    const scopeId = state.scopes.selectedScopeId;
    const { trace } = moveRef.current;
    const top = baseMapNormalizedToWorld({ x: 0.5, y: 0 }, baseMap);
    const bottom = baseMapNormalizedToWorld({ x: 0.5, y: 1 }, baseMap);
    const host = baseMapNormalizedToWorld({ x: 0.5, y: 0.5 }, hostBaseMap);
    const polyline = getPlanPolylineFromElevationRect({
      corners: [start, cursor],
      imageSize: { width, height },
      trace,
      segments: entry?.segments,
      hostAltitude: host?.y,
      topAltitude: top?.y,
      bottomAltitude: bottom?.y,
    });
    if (!polyline || !scopeId) {
      if (!scopeId) {
        dispatch(setToaster({ message: noScopeS, severity: "warning" }));
      }
      setRect(null);
      return;
    }
    try {
      const annotation = await createPlanPolylineFromElevationRectService({
        polyline,
        hostBaseMap,
        projectId: hostBaseMap.projectId ?? state.projects.selectedProjectId,
        scopeId,
        draftProps:
          state.mapEditor.draftPropsByTemplateId?.[PLAN_POLYLINE_DRAFT_KEY],
        createAnnotation,
      });
      // selected: highlighted on the elevation, toolbar at hand on the plan
      if (annotation) {
        dispatch(
          setSelectedItem({
            id: annotation.id,
            nodeId: annotation.id,
            type: "NODE",
            nodeType: "ANNOTATION",
            annotationType: "POLYLINE",
            listingId: null,
            annotationTemplateId: undefined,
            pointId: null,
            partId: null,
            partType: null,
          })
        );
      }
    } catch (err) {
      console.error("[baseMapTraces] rectangle commit failed", err);
    }
    setRect(null);
  };

  const handleRectMouseMove = ({ point }) => {
    setRect((r) => (r && !r.committing ? { ...r, cursor: point } : r));
  };
  const handleRectClick = ({ point }) => {
    const current = rectRef.current;
    if (!current) {
      setRect({ start: point, cursor: point, committing: false });
      return;
    }
    if (current.committing) return;
    if (point.x === current.start.x || point.y === current.start.y) {
      setRect(null);
      return;
    }
    setRect({ ...current, cursor: point, committing: true });
    commitRect({ start: current.start, cursor: point });
  };

  const handleImageMouseMove = ({ point, event }) => {
    if (rectToolRef.current && point) {
      handleRectMouseMove({ point });
      return;
    }
    const { moving: on, grab: current } = moveRef.current;
    if (!on || !point) return;
    if (current) {
      if (current.committing) return;
      const cursor = event?.shiftKey
        ? constrainToAxis(current.corner, point)
        : point;
      setGrab((g) => (g && !g.committing ? { ...g, cursor } : g));
      return;
    }
    const corner = findMovableCorner(point);
    setMoveHover((prev) =>
      prev?.id === corner?.id && prev?.x === corner?.x && prev?.y === corner?.y
        ? prev
        : corner
    );
  };

  // No tool on: a click on a footprint toggles the selection of its
  // annotation in the editor (Shift: within a multiple selection).
  const toggleFootprintSelection = (point, event) => {
    const { footprints: list, hostAnnotations: hosts } = moveRef.current;
    const k = viewportRef.current?.getCameraMatrix?.()?.k;
    // (only the annotations of the host plan: not the overlaid ones)
    const hostIds = new Set(hosts.map((a) => a.id));
    const footprint = findFootprintAt(
      list.filter((f) => hostIds.has(f.id) && !isForeignFootprintId(f.id)),
      point,
      SELECT_REACH_PX / (k > 0 ? k : 1)
    );
    if (!footprint) return;
    const item = buildAnnotationSelectionItem(
      hosts.find((a) => a.id === footprint.id)
    );
    if (!item) return;
    if (event?.shiftKey) dispatch(toggleItemSelection(item));
    else if (footprint.selected) dispatch(removeSelectedItem(item.id));
    else dispatch(setSelectedItem(item));
  };

  const handleImageClick = ({ point, event }) => {
    if (rectToolRef.current && point) {
      handleRectClick({ point });
      return;
    }
    const { moving: on, grab: current } = moveRef.current;
    if (!point) return;
    if (!on) {
      if (!moveRef.current.measuring) toggleFootprintSelection(point, event);
      return;
    }
    if (!current) {
      const corner = findMovableCorner(point);
      if (!corner) return;
      const footprint = moveRef.current.footprints.find(
        (f) => f.id === corner.id
      );
      setMoveHover(null);
      setGrab({
        id: corner.id,
        corner: { x: corner.x, y: corner.y },
        cursor: { x: corner.x, y: corner.y },
        origin: { x: footprint.x, y: footprint.y },
        committing: false,
      });
      return;
    }
    if (current.committing) return;
    const cursor = event?.shiftKey
      ? constrainToAxis(current.corner, point)
      : point;
    if (cursor.x === current.corner.x && cursor.y === current.corner.y) {
      setGrab(null);
      return;
    }
    setGrab({ ...current, cursor, committing: true });
    commitMove({ ...current, cursor });
  };

  // Escape: drops the footprint in hand, then leaves the tool.
  const hasGrab = Boolean(grab);
  useEffect(() => {
    if (!moving) return undefined;
    function onKeyDown(e) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (hasGrab) setGrab(null);
      else setMoving(false);
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [moving, hasGrab]);

  // Escape: drops the rectangle being drawn, then leaves the tool.
  const hasRect = Boolean(rect);
  useEffect(() => {
    if (!drawingRect) return undefined;
    function onKeyDown(e) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (hasRect) setRect(null);
      else setDrawingRect(false);
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [drawingRect, hasRect]);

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
        <Tooltip title={pickBaseMapS} arrow enterDelay={600}>
          <Box
            role="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => setMenuAnchor(e.currentTarget)}
            sx={{
              display: "flex",
              alignItems: "center",
              minWidth: 0,
              pl: 0.5,
              borderRadius: 1,
              cursor: "pointer",
              "&:hover": { bgcolor: "action.hover" },
            }}
          >
            <Typography
              variant="body2"
              noWrap
              sx={{ fontWeight: 600, color: "panel.textPrimary", minWidth: 0 }}
            >
              {baseMap.name}
            </Typography>
            <ArrowDropDownIcon
              fontSize="small"
              sx={{ color: "panel.textLight" }}
            />
          </Box>
        </Tooltip>
        <Menu
          anchorEl={menuAnchor}
          open={Boolean(menuAnchor)}
          onClose={() => setMenuAnchor(null)}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {(traces ?? []).map((t) => (
            <MenuItem
              key={t.baseMap.id}
              dense
              selected={t.baseMap.id === baseMapId}
              onClick={() => pickBaseMap(t.baseMap.id)}
            >
              {t.baseMap.name}
            </MenuItem>
          ))}
        </Menu>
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
        <Tooltip title={footprintDistanceS} arrow>
          <Box
            onMouseDown={(e) => e.stopPropagation()}
            sx={{ display: "flex", cursor: "default" }}
          >
            <FieldAnnotationHeight
              annotation={{ id: "footprintDistance", d: footprintDistance }}
              field="d"
              label="±"
              onChange={(next) =>
                updateStored({
                  footprintDistance:
                    typeof next.d === "number"
                      ? Math.abs(next.d)
                      : DEFAULT_FOOTPRINT_DISTANCE,
                })
              }
            />
          </Box>
        </Tooltip>
        <CountChip
          count={annotationsCount}
          on={annotationsOn}
          title={annotationsOn ? hideAnnotationsS : showAnnotationsS}
          onToggle={() => updateStored({ annotationsOn: !annotationsOn })}
        />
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
          position: "relative",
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
          onImageClick={handleImageClick}
          onImageMouseMove={handleImageMouseMove}
        >
          {/* « Rectangle » being drawn */}
          {rect && (
            <rect
              x={Math.min(rect.start.x, rect.cursor.x)}
              y={Math.min(rect.start.y, rect.cursor.y)}
              width={Math.abs(rect.cursor.x - rect.start.x)}
              height={Math.abs(rect.cursor.y - rect.start.y)}
              fill={OFFSET_ZONE_COLOR}
              fillOpacity={0.15}
              stroke={OFFSET_ZONE_COLOR}
              strokeWidth={1.5}
              strokeDasharray={rect.committing ? undefined : "5 4"}
              vectorEffect="non-scaling-stroke"
              style={{ pointerEvents: "none" }}
            />
          )}
          {/* annotations of the host plan, projected on the elevation.
            The stroke keeps a flat one (no height) visible. */}
          {footprints.map((f) => (
            <rect
              key={f.id}
              // in hand (« Déplacer »): follows the pointer
              x={f.x + (grabOffset && f.id === grab.id ? grabOffset.x : 0)}
              y={f.y + (grabOffset && f.id === grab.id ? grabOffset.y : 0)}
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
          {/* « Déplacer »: where the footprint in hand comes from, and the
            corner grabbed / about to be (zero-length lines with round caps
            = dots of a fixed screen size) */}
          {grabOffset && (
            <g style={{ pointerEvents: "none" }}>
              <rect
                x={grabbedFootprint.x}
                y={grabbedFootprint.y}
                width={grabbedFootprint.width}
                height={grabbedFootprint.height}
                fill="none"
                stroke={MOVE_COLOR}
                strokeWidth={1}
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={grab.corner.x}
                y1={grab.corner.y}
                x2={grab.cursor.x}
                y2={grab.cursor.y}
                stroke={MOVE_COLOR}
                strokeWidth={1}
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={grab.cursor.x}
                y1={grab.cursor.y}
                x2={grab.cursor.x}
                y2={grab.cursor.y}
                stroke={MOVE_COLOR}
                strokeWidth={8}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )}
          {moving && !grab && moveHover && (
            <line
              x1={moveHover.x}
              y1={moveHover.y}
              x2={moveHover.x}
              y2={moveHover.y}
              stroke={MOVE_COLOR}
              strokeWidth={10}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              style={{ pointerEvents: "none" }}
            />
          )}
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
        {/* tools of the image, centred at the bottom: one at a time */}
        <Paper
          elevation={2}
          onMouseDown={(e) => e.stopPropagation()}
          onMouseMove={(e) => e.stopPropagation()}
          sx={{
            position: "absolute",
            bottom: 8,
            left: "50%",
            transform: "translateX(-50%)",
            display: "flex",
            alignItems: "center",
            gap: 0.25,
            px: 0.5,
            py: 0.25,
            borderRadius: 2,
            "&, & *": { cursor: "default !important" },
            "& button, & button *": { cursor: "pointer !important" },
          }}
        >
          {[
            {
              key: "MEASURE",
              on: measuring,
              title: measureS,
              Icon: StraightenIcon,
            },
            ...(readOnly
              ? []
              : [
                  {
                    key: "RECT",
                    on: drawingRect,
                    title: rectS,
                    Icon: CropSquareIcon,
                  },
                  { key: "MOVE", on: moving, title: moveS, Icon: OpenWithIcon },
                ]),
          ].map(({ key, on, title, Icon }) => (
            <Tooltip key={key} title={title} arrow>
              {/* armed tool: filled, like a selected toggle button */}
              <IconButton
                size="small"
                aria-pressed={on}
                onClick={() => setTool(on ? null : key)}
                sx={{
                  borderRadius: 1.5,
                  ...(on && {
                    bgcolor: "primary.main",
                    color: "primary.contrastText",
                    "&:hover": { bgcolor: "primary.dark" },
                  }),
                }}
              >
                <Icon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          ))}
        </Paper>
        {moving && (
          <Box
            sx={{
              position: "absolute",
              left: 8,
              bottom: 8,
              px: 1,
              py: 0.25,
              borderRadius: 1,
              bgcolor: "rgba(0,0,0,0.6)",
              color: "common.white",
              pointerEvents: "none",
            }}
          >
            <Typography variant="caption">
              {grab ? moveDropS : moveGrabS}
            </Typography>
          </Box>
        )}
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
