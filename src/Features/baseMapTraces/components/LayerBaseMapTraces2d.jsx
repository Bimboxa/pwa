import { useEffect, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  selectSelectedItems,
  setSelectedItem,
} from "Features/selection/selectionSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { setSelectedBaseMapsListingId } from "Features/mapEditor/mapEditorSlice";
import { toggleBaseMapVisibleIn2d } from "Features/viewers/viewersSlice";
import {
  addTraceBreakpoint,
  moveTraceBreakpoint,
  removeTraceBreakpoints,
  setSelectedTraceSegment,
} from "../baseMapTracesSlice";

import createOffsetZoneBandService from "../services/createOffsetZoneBandService";
import splitOffsetZoneBandService from "../services/splitOffsetZoneBandService";
import updateOffsetZoneBandEdgesService from "../services/updateOffsetZoneBandEdgesService";
import updateOffsetZoneOffsetService from "Features/offsetZones/services/updateOffsetZoneOffsetService";

import { OFFSET_ZONE_COLOR } from "Features/offsetZones/utils/offsetZonePredicates";
import useDeleteAnnotation from "Features/annotations/hooks/useDeleteAnnotation";
import useSelectMainBaseMap from "Features/threedEditor/hooks/useSelectMainBaseMap";
import getBestSnap from "Features/mapEditor/utils/getBestSnap";

import { MIN_SEGMENT } from "../utils/buildTraceSegments";
import getBaseMapPoseFromTraceGesture from "../utils/getBaseMapPoseFromTraceGesture";
import { getTracePoint } from "../utils/getBaseMapTrace";
import { setTraceHover } from "../services/traceHoverStore";

const HALO = "rgba(255, 255, 255, 0.85)";
const LOCKED_COLOR = "#9e9e9e";
// Trace of a base map switched off in the list (`ghost` entry).
const GHOST_OPACITY = 0.35;
// Abscissas (normalized) closer than this are the same breakpoint.
const SAME_X = 1e-4;

// Screen px.
const DRAG_THRESHOLD = 3;
const SNAP_THRESHOLD = 12;
const HIT_WIDTH = 12;
const VERTEX_SIZE = 4.5;
const SNAP_MARKER_SIZE = 9;
// Safety net: a committed gesture stops waiting for its data after this.
const SETTLE_TIMEOUT_MS = 1000;

const SNAP_MODES = { vertex: true, midpoint: false, projection: true };
const ANGLE_STEP = Math.PI / 4;

const sameX = (p, q) => Math.abs(p - q) < 1e-6;

// The trace entry as drawn: the stored one, with the gesture in progress
// (or just committed) applied.
function applyDraft(entry, draft) {
  const { trace } = entry;
  let { a, b, normalPxPerM } = trace;
  let { segments, breakpoints } = entry;
  if (draft?.baseMapId === entry.baseMap.id) {
    if (draft.type === "POSE") {
      const turn =
        Math.atan2(draft.b.y - draft.a.y, draft.b.x - draft.a.x) -
        Math.atan2(b.y - a.y, b.x - a.x);
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      normalPxPerM = {
        x: normalPxPerM.x * cos - normalPxPerM.y * sin,
        y: normalPxPerM.x * sin + normalPxPerM.y * cos,
      };
      a = draft.a;
      b = draft.b;
    } else if (draft.type === "OFFSET") {
      segments = segments.map((s) =>
        s.key === draft.segKey ? { ...s, offset: draft.offset } : s
      );
    } else if (draft.type === "BREAKPOINT") {
      const move = (x) => (sameX(x, draft.fromX) ? draft.x : x);
      breakpoints = breakpoints.map((bp) => ({ ...bp, x: move(bp.x) }));
      segments = segments.map((s) =>
        s.kind === "ZONE" ? s : { ...s, x0: move(s.x0), x1: move(s.x1) }
      );
    }
  }
  return { a, b, normalPxPerM, segments, breakpoints };
}

// World-space layer of the 2D editor: the VERTICAL base maps switched on in
// the base maps list, each drawn as the red line where its plane meets the
// displayed HORIZONTAL base map (`traces` of useBaseMapTraces).
// - click on the trace / its name: selects the base map (BASE_MAP item); the
//   selected trace shows its two end vertices and its breakpoints;
// Same gestures as a selected polyline:
// - hovering the selected trace shows the add-point helper under the cursor
//   and a click adds the breakpoint there (splits an offset band, or adds a
//   session point on the base line);
// - with Shift held there is no helper: the click selects the segment;
// - a segment selected: no point is added. A drag shifts the selected
//   segment along the normal of the base map — on release an offset zone
//   (full-height band) is created or its `zoneOffset` updated; a plain click
//   on it unselects it, a click on another segment selects that one;
// - click on a breakpoint: selects it; Delete / Backspace removes it (the
//   two segments merge: a band takes over the base line next to it, the
//   left band takes over the right one);
// - drag of a breakpoint: slides it along the trace (edges of the bands);
// - drag of an end vertex: turns the base map about the other end (Shift:
//   45° steps);
// - « Déplacer » command (M): the standard move tool of the annotations
//   (Features/annotationTransform) carries the trace, exposed to it as a
//   pseudo POLYLINE by getBaseMapTraceAnnotations — nothing of it lives here.
// The pose is not editable when driven by a section mark (`poseLocked`).
// A `ghost` entry (base map switched off in the list) is only its bare line
// and its name, drawn lighter: a click switches the base map on.
// Self-contained gestures (window listeners + getScreenCTM): the editor's
// pan / draw / selection never see them.
// Hidden in the captures.
export default function LayerBaseMapTraces2d({
  traces,
  basePose,
  baseMap,
  annotations,
  onPoseCommit,
  interactive = true,
  readOnly = false,
}) {
  const dispatch = useDispatch();

  // strings

  const lockedS = "Position pilotée par un trait de coupe";
  const pointAddedS = "Point ajouté";
  const openS = "Ouvrir le fond de plan";
  const showS = "Afficher le plan vertical";
  const dimS = "Rendre le plan vertical discret";

  // data

  const selectedItems = useSelector(selectSelectedItems);
  const selectedSegment = useSelector((s) => s.baseMapTraces.selectedSegment);
  const selectedBaseMapId =
    selectedItems?.[0]?.type === "BASE_MAP" ? selectedItems[0].id : null;

  // state

  // Gesture in progress, or committed and waiting for its data (`settling`):
  // { type: "POSE" | "OFFSET" | "BREAKPOINT", baseMapId, ... }
  const [draft, setDraft] = useState(null);
  const draftRef = useRef(null);
  const dragRef = useRef(null);
  const worldRef = useRef(null);
  // Add-point helper: { baseMapId, segKey, x } under the cursor.
  const [hover, setHover] = useState(null);
  const handlersRef = useRef({});
  const flippedByBaseMapId = useSelector(
    (s) => s.baseMapTraces.flippedByBaseMapId
  );

  // The helper position is mirrored for the preview popper (red line on the
  // image of the base map).
  // A hovered or dragged breakpoint shows the line too: { baseMapId, x }.
  const [breakpointHover, setBreakpointHover] = useState(null);
  useEffect(() => {
    const source =
      draft?.type === "BREAKPOINT" ? draft : (hover ?? breakpointHover);
    setTraceHover(source ? { baseMapId: source.baseMapId, x: source.x } : null);
  }, [hover, breakpointHover, draft]);
  useEffect(() => () => setTraceHover(null), []);
  // Selected breakpoint (vertex) of the selected trace: { baseMapId, key }.
  const [selectedBreakpoint, setSelectedBreakpoint] = useState(null);
  const deleteAnnotation = useDeleteAnnotation();
  const selectMainBaseMap = useSelectMainBaseMap();
  // Measured width of each name (screen px), to stand the « open » button
  // right after it.
  const [labelWidths, setLabelWidths] = useState({});

  const updateDraft = (next) => {
    draftRef.current = next;
    setDraft(next);
  };

  // A committed gesture keeps its preview until the stored geometry changes.
  useEffect(() => {
    if (!draft?.settling) return undefined;
    const entry = traces?.find((t) => t.baseMap.id === draft.baseMapId);
    if (!entry || entry.signature !== draft.fromSignature) {
      draftRef.current = null;
      setDraft(null);
      return undefined;
    }
    const timer = setTimeout(() => {
      draftRef.current = null;
      setDraft(null);
    }, SETTLE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [draft, traces]);

  // Escape drops the gesture in progress.
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key !== "Escape" || !dragRef.current) return;
      dragRef.current.cancelled = true;
      setBreakpointHover(null);
      draftRef.current = null;
      setDraft(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // The selected breakpoint, while its trace is the selected base map.
  const selectedBreakpointEntry =
    selectedBreakpoint && selectedBreakpoint.baseMapId === selectedBaseMapId
      ? (traces?.find((t) => t.baseMap.id === selectedBaseMapId) ?? null)
      : null;
  const selectedBreakpointKey = selectedBreakpointEntry?.breakpoints.some(
    (bp) => bp.key === selectedBreakpoint.key
  )
    ? selectedBreakpoint.key
    : null;

  // Delete / Backspace removes the selected breakpoint (not while typing);
  // Shift hides the add-point helper (the click then selects the segment).
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Shift") {
        setHover(null);
        return;
      }
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (!selectedBreakpointKey || readOnly) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable)
        return;
      const bp = selectedBreakpointEntry.breakpoints.find(
        (b) => b.key === selectedBreakpointKey
      );
      if (!bp) return;
      e.preventDefault();
      e.stopPropagation();
      handlersRef.current.deleteBreakpoint?.(selectedBreakpointEntry, bp);
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [selectedBreakpointKey, selectedBreakpointEntry, readOnly]);

  // helpers

  // Pointer → base map px + screen px per base map px, via the CTM of the
  // basePose group (camera included).
  const toLocal = (e) => {
    const ctm = worldRef.current?.getScreenCTM?.();
    if (!ctm) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      ctm.inverse()
    );
    return { x: pt.x, y: pt.y, scale: Math.hypot(ctm.a, ctm.b) || 1 };
  };

  // Abscissa [0..1] of a point projected on the trace.
  const getAbscissa = (trace, p) => {
    const ux = trace.b.x - trace.a.x;
    const uy = trace.b.y - trace.a.y;
    const len2 = ux * ux + uy * uy || 1;
    return ((p.x - trace.a.x) * ux + (p.y - trace.a.y) * uy) / len2;
  };

  const selectTrace = (entry) => {
    if (entry.baseMap.id === selectedBaseMapId) return;
    dispatch(
      setSelectedItem({
        id: entry.baseMap.id,
        type: "BASE_MAP",
        listingId: entry.baseMap.listingId,
      })
    );
  };

  const selectSegment = (entry, seg) => {
    setSelectedBreakpoint(null);
    dispatch(
      setSelectedTraceSegment(
        seg
          ? {
              baseMapId: entry.baseMap.id,
              key: seg.key,
              kind: seg.kind,
              zoneId: seg.zoneId,
              x0: seg.x0,
              x1: seg.x1,
            }
          : null
      )
    );
  };

  // The uncut trace (no band, no breakpoint): one BASE segment.
  const isWholeTrace = (entry) =>
    entry.segments.filter((s) => s.kind !== "ZONE").length === 1 &&
    entry.segments.every((s) => s.kind !== "BAND");

  // getBestSnap may return a far PROJECTION (the nearest segment, whatever
  // the distance): only a snap within reach of the cursor is kept, so the
  // gesture stays free everywhere else.
  const snapPoint = (p, sources, scale) => {
    const snap = getBestSnap(p, sources, SNAP_THRESHOLD / scale, SNAP_MODES);
    if (!snap) return null;
    const distance = Math.hypot(snap.x - p.x, snap.y - p.y) * scale;
    return distance <= SNAP_THRESHOLD ? snap : null;
  };

  // handlers

  const startDrag = (e, drag) => {
    const local = toLocal(e);
    if (!local) return;
    e.preventDefault();
    dragRef.current = {
      ...drag,
      startClient: { x: e.clientX, y: e.clientY },
      startLocal: { x: local.x, y: local.y },
      sources: annotations ?? [],
      moved: false,
    };
    setHover(null);
    // Window listeners: the gesture survives the re-renders of the trace
    // and whatever else captures the pointer.
    const onMove = (ev) => handlersRef.current.move?.(ev);
    const onUp = (ev) => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      // The click closing a drag must not reach the editor (it would clear
      // the selection when released off the trace).
      if (dragRef.current?.moved) {
        const swallow = (clickEvent) => clickEvent.stopPropagation();
        window.addEventListener("click", swallow, true);
        setTimeout(() => window.removeEventListener("click", swallow, true), 0);
      }
      handlersRef.current.up?.(ev);
    };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // no capture: the window listeners carry the gesture anyway
    }
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
  };

  // Segment of the trace selected in the toolbar, if any. Without one the
  // selected trace is in "line" state: its segments take new points.
  const getSelectedSegmentKey = (entry) =>
    entry.baseMap.id === selectedBaseMapId &&
    selectedSegment?.baseMapId === entry.baseMap.id &&
    entry.segments.some((s) => s.key === selectedSegment.key)
      ? selectedSegment.key
      : null;

  const handleSegmentPointerDown = (e, entry, seg) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (entry.baseMap.id !== selectedBaseMapId) {
      selectTrace(entry);
      selectSegment(entry, null);
      return;
    }
    if (draftRef.current) return;
    const selectedKey = getSelectedSegmentKey(entry);
    // Line state: a click adds a breakpoint under the cursor (an offset
    // zone drawn on the elevation takes none: the click selects it).
    if (!selectedKey) {
      const clickAction = seg.kind === "ZONE" || e.shiftKey ? "SELECT" : "ADD";
      startDrag(e, { type: "CLICK", entry, seg, clickAction });
      return;
    }
    // Segment state: the selected segment is shifted by a drag (a plain
    // click goes back to the line state); a click on another one selects it.
    if (seg.key !== selectedKey) {
      startDrag(e, { type: "CLICK", entry, seg, clickAction: "SELECT" });
      return;
    }
    // The only segment of an uncut trace is the line itself: its shift
    // moves the base map (no offset zone), so it needs a free pose.
    const isLine = seg.kind === "BASE" && isWholeTrace(entry);
    if (isLine && entry.poseLocked && !readOnly) {
      dispatch(setToaster({ message: lockedS }));
    }
    startDrag(e, {
      type: readOnly || (isLine && entry.poseLocked) ? "CLICK" : "OFFSET",
      entry,
      seg,
      isLine,
      clickAction: "DESELECT",
    });
  };

  const handleSegmentHover = (e, entry, seg) => {
    if (dragRef.current || readOnly || seg.kind === "ZONE" || e.shiftKey) {
      if (hover) setHover(null);
      return;
    }
    if (entry.baseMap.id !== selectedBaseMapId) return;
    if (getSelectedSegmentKey(entry)) return;
    const local = toLocal(e);
    if (!local) return;
    const x = getAbscissa(entry.trace, local);
    const valid = x - seg.x0 >= MIN_SEGMENT && seg.x1 - x >= MIN_SEGMENT;
    setHover(
      valid ? { baseMapId: entry.baseMap.id, segKey: seg.key, x } : null
    );
  };

  const handleLabelPointerDown = (e, entry) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    selectTrace(entry);
    selectSegment(entry, null);
  };

  const handleEndPointerDown = (e, entry, end) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (draftRef.current || readOnly || entry.poseLocked) return;
    startDrag(e, { type: "ROTATE", entry, end });
  };

  const handleBreakpointPointerDown = (e, entry, breakpoint) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (draftRef.current || !breakpoint) return;
    startDrag(e, {
      type: readOnly ? "CLICK" : "BREAKPOINT",
      entry,
      breakpoint,
      clickAction: "SELECT_BREAKPOINT",
    });
  };

  const handlePointerMove = (e) => {
    const drag = dragRef.current;
    if (!drag || drag.cancelled) return;
    if (!drag.moved) {
      const dx = e.clientX - drag.startClient.x;
      const dy = e.clientY - drag.startClient.y;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
    }
    if (drag.type === "CLICK") return;
    const local = toLocal(e);
    if (!local) return;
    const { entry } = drag;
    const { trace } = entry;
    const baseMapId = entry.baseMap.id;
    const delta = {
      x: local.x - drag.startLocal.x,
      y: local.y - drag.startLocal.y,
    };

    if (drag.type === "OFFSET") {
      const n = trace.normalPxPerM;
      const meters = (delta.x * n.x + delta.y * n.y) / (n.x * n.x + n.y * n.y);
      const offset = Math.round((drag.seg.offset + meters) * 1000) / 1000;
      updateDraft({ type: "OFFSET", baseMapId, segKey: drag.seg.key, offset });
      return;
    }

    if (drag.type === "BREAKPOINT") {
      const bp = drag.breakpoint;
      const x = Math.min(bp.max, Math.max(bp.min, getAbscissa(trace, local)));
      updateDraft({ type: "BREAKPOINT", baseMapId, fromX: bp.x, x });
      // still under the cursor once dropped
      setBreakpointHover({ baseMapId, x });
      return;
    }

    if (drag.type === "ROTATE") {
      const pivot = drag.end === "a" ? trace.b : trace.a;
      const length = Math.hypot(trace.b.x - trace.a.x, trace.b.y - trace.a.y);
      const snap = e.shiftKey
        ? null
        : snapPoint(local, drag.sources, local.scale);
      const target = snap ?? local;
      let angle = Math.atan2(target.y - pivot.y, target.x - pivot.x);
      if (e.shiftKey) angle = Math.round(angle / ANGLE_STEP) * ANGLE_STEP;
      const moved = {
        x: pivot.x + Math.cos(angle) * length,
        y: pivot.y + Math.sin(angle) * length,
      };
      updateDraft({
        type: "POSE",
        baseMapId,
        a: drag.end === "a" ? moved : pivot,
        b: drag.end === "a" ? pivot : moved,
        snap,
      });
    }
  };

  const commitDraft = async (drag, dropped) => {
    const { entry } = drag;
    const baseMapId = entry.baseMap.id;

    if (dropped.type === "OFFSET") {
      const { seg } = drag;
      if (dropped.offset === seg.offset) return false;
      // The uncut trace: the whole base map moves along its normal.
      if (drag.isLine) {
        const n = entry.trace.normalPxPerM;
        const shift = { x: n.x * dropped.offset, y: n.y * dropped.offset };
        const { a, b } = entry.trace;
        const patch = getBaseMapPoseFromTraceGesture({
          source: entry.baseMap,
          host: baseMap,
          a0: a,
          b0: b,
          a1: { x: a.x + shift.x, y: a.y + shift.y },
          b1: { x: b.x + shift.x, y: b.y + shift.y },
        });
        if (!patch) return false;
        return Boolean(await onPoseCommit?.(baseMapId, patch));
      }
      if (seg.zoneId) {
        const result = await updateOffsetZoneOffsetService({
          zoneId: seg.zoneId,
          zoneOffset: dropped.offset,
          dispatch,
        });
        return Boolean(result?.ok);
      }
      const zoneId = await createOffsetZoneBandService({
        baseMapId,
        projectId: entry.baseMap.projectId,
        x0: seg.x0,
        x1: seg.x1,
        zoneOffset: dropped.offset,
        dispatch,
      });
      if (!zoneId) return false;
      dispatch(
        setSelectedTraceSegment({
          baseMapId,
          key: `ZONE::${zoneId}`,
          kind: "BAND",
          zoneId,
          x0: seg.x0,
          x1: seg.x1,
        })
      );
      return true;
    }

    if (dropped.type === "BREAKPOINT") {
      const bp = drag.breakpoint;
      if (sameX(bp.x, dropped.x)) return false;
      // The selected segment may hold this breakpoint: its extent is stale.
      dispatch(setSelectedTraceSegment(null));
      if (bp.kind === "SESSION") {
        dispatch(
          moveTraceBreakpoint({ baseMapId, fromX: bp.x, toX: dropped.x })
        );
        return true;
      }
      const result = await updateOffsetZoneBandEdgesService({
        edges: bp.edges.map((edge) => ({
          zoneId: edge.zoneId,
          fromX: edge.x,
          toX: dropped.x,
        })),
        dispatch,
      });
      return Boolean(result?.ok);
    }

    if (dropped.type === "POSE") {
      const patch = getBaseMapPoseFromTraceGesture({
        source: entry.baseMap,
        host: baseMap,
        a0: entry.trace.a,
        b0: entry.trace.b,
        a1: dropped.a,
        b1: dropped.b,
      });
      if (!patch) return false;
      return Boolean(await onPoseCommit?.(baseMapId, patch));
    }
    return false;
  };

  const addBreakpoint = async (entry, seg, x) => {
    if (readOnly || seg.kind === "ZONE") return;
    if (x - seg.x0 < MIN_SEGMENT || seg.x1 - x < MIN_SEGMENT) return;
    // The split segment is no longer the one selected.
    dispatch(setSelectedTraceSegment(null));
    setHover(null);
    if (seg.kind === "BAND") {
      await splitOffsetZoneBandService({ zoneId: seg.zoneId, x, dispatch });
    } else {
      dispatch(addTraceBreakpoint({ baseMapId: entry.baseMap.id, x }));
    }
    dispatch(setToaster({ message: pointAddedS }));
  };

  const handlePointerUp = async (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    const dropped = draftRef.current;
    if (e.type === "pointercancel" || drag.cancelled) {
      updateDraft(null);
      return;
    }
    if (!drag.moved || !dropped) {
      updateDraft(null);
      if (drag.moved) return;
      if (drag.clickAction === "SELECT_BREAKPOINT") {
        dispatch(setSelectedTraceSegment(null));
        setSelectedBreakpoint({
          baseMapId: drag.entry.baseMap.id,
          key: drag.breakpoint.key,
        });
        return;
      }
      if (!drag.seg) return;
      if (drag.clickAction === "ADD") {
        const x = getAbscissa(drag.entry.trace, drag.startLocal);
        await addBreakpoint(drag.entry, drag.seg, x);
      } else if (drag.clickAction === "SELECT") {
        selectSegment(drag.entry, drag.seg);
      } else if (drag.clickAction === "DESELECT") {
        selectSegment(drag.entry, null);
      }
      return;
    }
    updateDraft({
      ...dropped,
      snap: null,
      settling: true,
      fromSignature: drag.entry.signature,
    });
    const written = await commitDraft(drag, dropped);
    // Nothing written (zero move, failure): back to the stored geometry.
    if (!written && draftRef.current?.settling) updateDraft(null);
  };

  // Removes a breakpoint: its two segments merge. A session point simply
  // goes; a band takes over the base line next to it; between two bands the
  // left one takes over the right one, whose zone is deleted.
  const deleteBreakpoint = async (entry, bp) => {
    setBreakpointHover(null);
    const baseMapId = entry.baseMap.id;
    setSelectedBreakpoint(null);
    dispatch(setSelectedTraceSegment(null));
    if (bp.kind === "SESSION") {
      dispatch(removeTraceBreakpoints({ baseMapId, xs: [bp.x] }));
      return;
    }
    const chain = entry.segments.filter((s) => s.kind !== "ZONE");
    const left = chain.find((s) => Math.abs(s.x1 - bp.x) < 1e-4);
    const right = chain.find((s) => Math.abs(s.x0 - bp.x) < 1e-4);
    if (!left || !right) return;
    let edge = null;
    if (left.kind === "BAND") {
      edge = { zoneId: left.zoneId, fromX: left.x1, toX: right.x1 };
      if (right.kind === "BAND") await deleteAnnotation(right.zoneId);
    } else if (right.kind === "BAND") {
      edge = { zoneId: right.zoneId, fromX: right.x0, toX: left.x0 };
    }
    if (edge)
      await updateOffsetZoneBandEdgesService({ edges: [edge], dispatch });
  };

  handlersRef.current = {
    move: handlePointerMove,
    up: handlePointerUp,
    deleteBreakpoint,
  };

  const stop = (e) => e.stopPropagation();

  const handleGhostClick = (e, entry) => {
    e.stopPropagation();
    dispatch(toggleBaseMapVisibleIn2d(entry.baseMap.id));
  };

  // Eye after the name: switches the base map on / off (same toggle as its
  // image eye in the base maps list). Switched off, its trace is a ghost —
  // no longer selectable: a selection on it is dropped.
  const handleEyePointerDown = (e, entry) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    if (!entry.ghost && entry.baseMap.id === selectedBaseMapId) {
      dispatch(setSelectedItem(null));
    }
    dispatch(toggleBaseMapVisibleIn2d(entry.baseMap.id));
  };

  // (in the fixed-scale group of the name, right after it)
  const renderEye = (entry) => {
    const id = entry.baseMap.id;
    const opacity = entry.ghost ? GHOST_OPACITY + 0.15 : 1;
    return (
      <g
        transform={`translate(${10 + (labelWidths[id] ?? 0) + 12}, -14)`}
        onPointerDown={(e) => handleEyePointerDown(e, entry)}
        {...gestureProps}
        style={{ pointerEvents, cursor: "pointer" }}
      >
        <title>{entry.ghost ? showS : dimS}</title>
        {/* hit area */}
        <rect x={-9} y={-8} width={18} height={16} fill="transparent" />
        <path
          d="M -6.5 0 Q 0 -6 6.5 0 Q 0 6 -6.5 0 Z"
          fill="#fff"
          stroke={OFFSET_ZONE_COLOR}
          strokeOpacity={opacity}
          strokeWidth={1.3}
          strokeLinejoin="round"
        />
        <circle r={1.9} fill={OFFSET_ZONE_COLOR} fillOpacity={opacity} />
        {/* switched off: struck through */}
        {entry.ghost && (
          <path
            d="M -5.5 5 L 5.5 -5"
            stroke={OFFSET_ZONE_COLOR}
            strokeOpacity={opacity}
            strokeWidth={1.3}
            strokeLinecap="round"
          />
        )}
      </g>
    );
  };

  const handleOpenBaseMap = (e, entry) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    selectMainBaseMap(entry.baseMap.id);
    // Same sync as a row of the base maps list.
    if (entry.baseMap.listingId) {
      dispatch(setSelectedBaseMapsListingId(entry.baseMap.listingId));
    }
  };

  const measureLabel = (id) => (el) => {
    const width = el?.getComputedTextLength?.();
    if (!(width > 0) || Math.abs((labelWidths[id] ?? 0) - width) < 0.5) return;
    setLabelWidths((prev) => ({ ...prev, [id]: width }));
  };

  // render

  if (!traces?.length || !(basePose?.k > 0)) return null;

  const fixedScale = `scale(calc(1 / (var(--map-zoom, 1) * ${basePose.k})))`;
  const isDragging = Boolean(draft) && !draft.settling;
  const snapMarker = isDragging ? draft.snap : null;
  const pointerEvents = interactive ? "auto" : "none";
  const gestureProps = {
    onMouseDown: stop,
    onClick: stop,
    onDoubleClick: stop,
  };

  const line = (p, q, props) => (
    <line
      x1={p.x}
      y1={p.y}
      x2={q.x}
      y2={q.y}
      vectorEffect="non-scaling-stroke"
      {...props}
    />
  );

  return (
    <g
      ref={worldRef}
      transform={`translate(${basePose.x}, ${basePose.y}) scale(${basePose.k})`}
      style={{ pointerEvents: "none" }}
      data-capture-hide
    >
      {traces.map((entry) => {
        const id = entry.baseMap.id;
        if (entry.ghost) {
          const { a, b } = entry.trace;
          const ghostProps = {
            ...gestureProps,
            onClick: (e) => handleGhostClick(e, entry),
          };
          return (
            <g key={id}>
              {line(a, b, { stroke: HALO, strokeWidth: 3.5 })}
              {line(a, b, {
                stroke: OFFSET_ZONE_COLOR,
                strokeWidth: 1.5,
                strokeOpacity: GHOST_OPACITY,
              })}
              <g>
                <title>{showS}</title>
                {/* hit band */}
                {line(a, b, {
                  stroke: "transparent",
                  strokeWidth: HIT_WIDTH,
                  style: {
                    pointerEvents: interactive ? "stroke" : "none",
                    cursor: "pointer",
                  },
                  ...ghostProps,
                })}
                <g transform={`translate(${a.x}, ${a.y})`}>
                  <g style={{ transform: fixedScale }}>
                    <text
                      ref={measureLabel(id)}
                      x={10}
                      y={-10}
                      fontSize={12}
                      fontWeight={600}
                      fontFamily="Roboto, Helvetica, Arial, sans-serif"
                      fill={OFFSET_ZONE_COLOR}
                      fillOpacity={GHOST_OPACITY + 0.15}
                      stroke={HALO}
                      strokeWidth={3}
                      paintOrder="stroke"
                      {...ghostProps}
                      style={{
                        userSelect: "none",
                        pointerEvents,
                        cursor: "pointer",
                      }}
                    >
                      {entry.baseMap.name}
                    </text>
                    {renderEye(entry)}
                  </g>
                </g>
              </g>
            </g>
          );
        }
        const isSelected = id === selectedBaseMapId;
        const drawn = applyDraft(entry, draft);
        const point = (t, offset = 0) => getTracePoint(drawn, t, offset);
        const chain = drawn.segments.filter((s) => s.kind !== "ZONE");
        const whole = isWholeTrace(entry);
        const canMove = isSelected && !readOnly && !entry.poseLocked;
        const selectedKey = getSelectedSegmentKey(entry);
        const isLineState = isSelected && !selectedKey;

        // Steps between two consecutive segments, and at both ends.
        const connectors = [];
        // (none for the uncut trace: its shift moves the whole base map)
        (whole ? [] : chain).forEach((seg, index) => {
          const prevOffset = index > 0 ? chain[index - 1].offset : 0;
          if (prevOffset !== seg.offset) {
            connectors.push([
              point(seg.x0, prevOffset),
              point(seg.x0, seg.offset),
            ]);
          }
          if (index === chain.length - 1 && seg.offset !== 0) {
            connectors.push([point(seg.x1, seg.offset), point(seg.x1, 0)]);
          }
        });
        drawn.segments
          .filter((s) => s.kind === "ZONE")
          .forEach((seg) => {
            connectors.push([point(seg.x0, 0), point(seg.x0, seg.offset)]);
            connectors.push([point(seg.x1, 0), point(seg.x1, seg.offset)]);
          });

        const offsetDraft =
          isDragging && draft.type === "OFFSET" && draft.baseMapId === id
            ? drawn.segments.find((s) => s.key === draft.segKey)
            : null;
        const labelAnchor = point(0);

        return (
          <g key={id}>
            {/* the plane itself, under the shifted segments */}
            {isSelected &&
              !whole &&
              line(point(0), point(1), {
                stroke: OFFSET_ZONE_COLOR,
                strokeWidth: 1,
                strokeOpacity: 0.45,
                strokeDasharray: "2 3",
              })}

            {connectors.map(([p, q], index) => (
              <g key={`c-${index}`}>
                {line(p, q, {
                  stroke: OFFSET_ZONE_COLOR,
                  strokeWidth: 1,
                  strokeDasharray: "4 3",
                })}
              </g>
            ))}

            {drawn.segments.map((seg) => {
              const p = point(seg.x0, seg.offset);
              const q = point(seg.x1, seg.offset);
              const isSegSelected = seg.key === selectedKey;
              const width = isSegSelected ? 3.5 : isSelected ? 2.25 : 1.5;
              return (
                <g key={seg.key}>
                  {line(p, q, { stroke: HALO, strokeWidth: width + 2 })}
                  {line(p, q, {
                    stroke: OFFSET_ZONE_COLOR,
                    strokeWidth: width,
                    strokeDasharray: seg.kind === "ZONE" ? "6 4" : undefined,
                  })}
                  {/* hit band */}
                  {line(p, q, {
                    stroke: "transparent",
                    strokeWidth: HIT_WIDTH,
                    style: {
                      pointerEvents: interactive ? "stroke" : "none",
                      // crosshair while the add-point helper is shown
                      cursor:
                        hover?.baseMapId === id && hover.segKey === seg.key
                          ? "crosshair"
                          : isSegSelected && !readOnly
                            ? "move"
                            : "pointer",
                    },
                    onPointerDown: (e) =>
                      handleSegmentPointerDown(e, entry, seg),
                    onPointerMove: (e) => handleSegmentHover(e, entry, seg),
                    onPointerLeave: () => setHover(null),
                    ...gestureProps,
                  })}
                </g>
              );
            })}

            {/* name of the base map: selects it; after the name, an eye
                switches it off (ghost line) and, once selected, a button
                opens the base map */}
            <g transform={`translate(${labelAnchor.x}, ${labelAnchor.y})`}>
              <g style={{ transform: fixedScale }}>
                <text
                  ref={measureLabel(id)}
                  x={10}
                  y={-10}
                  fontSize={12}
                  fontWeight={600}
                  fontFamily="Roboto, Helvetica, Arial, sans-serif"
                  fill={OFFSET_ZONE_COLOR}
                  stroke={HALO}
                  strokeWidth={3}
                  paintOrder="stroke"
                  onPointerDown={(e) => handleLabelPointerDown(e, entry)}
                  {...gestureProps}
                  style={{
                    userSelect: "none",
                    pointerEvents,
                    cursor: "pointer",
                  }}
                >
                  {entry.baseMap.name}
                </text>
                {renderEye(entry)}
                {isSelected && (
                  <g
                    transform={`translate(${10 + (labelWidths[id] ?? 0) + 36}, -14)`}
                    onPointerDown={(e) => handleOpenBaseMap(e, entry)}
                    {...gestureProps}
                    style={{ pointerEvents, cursor: "pointer" }}
                  >
                    <title>{openS}</title>
                    <circle
                      cx={0}
                      cy={0}
                      r={9}
                      fill="#fff"
                      stroke={OFFSET_ZONE_COLOR}
                      strokeWidth={1.25}
                    />
                    {/* arrow leaving a frame: « go to » */}
                    <path
                      d="M -3.5 3.5 L 3.5 -3.5 M -1 -3.5 L 3.5 -3.5 L 3.5 1"
                      fill="none"
                      stroke={OFFSET_ZONE_COLOR}
                      strokeWidth={1.6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                )}
              </g>
            </g>

            {/* invisible axis of the trace, read by the preview popper
                (getVisibleTraceRange) to follow the camera */}
            {line(point(0), point(1), {
              "data-trace-axis": id,
              stroke: "none",
              style: { pointerEvents: "none" },
            })}
            {/* vertices of the selected trace: breakpoints, then both ends.
                A breakpoint is drawn at the end of each segment it cuts —
                on the shifted line of an offset segment, not on the main
                line (one vertex when both sides share their offset) */}
            {isSelected &&
              drawn.breakpoints
                .flatMap((bp) => {
                  const offsets = [
                    ...new Set(
                      chain
                        .filter(
                          (seg) =>
                            Math.abs(seg.x0 - bp.x) < SAME_X ||
                            Math.abs(seg.x1 - bp.x) < SAME_X
                        )
                        .map((seg) => Number(seg.offset) || 0)
                    ),
                  ];
                  if (offsets.length === 0) offsets.push(0);
                  return offsets.map((offset) => ({ bp, offset }));
                })
                .map(({ bp, offset }) => {
                  const p = point(bp.x, offset);
                  return (
                    <g
                      key={`${bp.key}:${offset}`}
                      transform={`translate(${p.x}, ${p.y})`}
                    >
                      <rect
                        x={-VERTEX_SIZE}
                        y={-VERTEX_SIZE}
                        width={VERTEX_SIZE * 2}
                        height={VERTEX_SIZE * 2}
                        fill={
                          bp.key === selectedBreakpointKey
                            ? OFFSET_ZONE_COLOR
                            : "#fff"
                        }
                        stroke={OFFSET_ZONE_COLOR}
                        strokeWidth={1.5}
                        onPointerDown={(e) =>
                          handleBreakpointPointerDown(
                            e,
                            entry,
                            entry.breakpoints.find((b) => b.key === bp.key)
                          )
                        }
                        onPointerEnter={() =>
                          setBreakpointHover({ baseMapId: id, x: bp.x })
                        }
                        onPointerLeave={() => setBreakpointHover(null)}
                        {...gestureProps}
                        style={{
                          transform: fixedScale,
                          pointerEvents,
                          cursor: readOnly ? "pointer" : "move",
                        }}
                      />
                    </g>
                  );
                })}
            {isSelected &&
              ["a", "b"].map((end) => {
                const p = point(end === "a" ? 0 : 1);
                const color = entry.poseLocked
                  ? LOCKED_COLOR
                  : OFFSET_ZONE_COLOR;
                return (
                  <g key={end} transform={`translate(${p.x}, ${p.y})`}>
                    <rect
                      x={-VERTEX_SIZE - 1}
                      y={-VERTEX_SIZE - 1}
                      width={(VERTEX_SIZE + 1) * 2}
                      height={(VERTEX_SIZE + 1) * 2}
                      fill="#fff"
                      stroke={color}
                      strokeWidth={2}
                      onPointerDown={(e) => handleEndPointerDown(e, entry, end)}
                      {...gestureProps}
                      style={{
                        transform: fixedScale,
                        pointerEvents,
                        cursor: canMove ? "crosshair" : "default",
                      }}
                    >
                      {entry.poseLocked && <title>{lockedS}</title>}
                    </rect>
                  </g>
                );
              })}

            {/* add-point helper of the line state */}
            {isLineState &&
              !isDragging &&
              hover?.baseMapId === id &&
              (() => {
                const seg = drawn.segments.find((s) => s.key === hover.segKey);
                if (!seg) return null;
                const p = point(hover.x, seg.offset);
                return (
                  <g transform={`translate(${p.x}, ${p.y})`}>
                    {/* triangle standing on the side the base map is
                        looked at from, tip on the trace: its +normal, or
                        the other side when the preview is flipped */}
                    <polygon
                      points="0,0 13,-6.5 13,6.5"
                      fill={OFFSET_ZONE_COLOR}
                      stroke="#fff"
                      strokeWidth={1.25}
                      strokeLinejoin="round"
                      style={{
                        transform: `${fixedScale} rotate(${
                          (Math.atan2(
                            drawn.normalPxPerM.y,
                            drawn.normalPxPerM.x
                          ) *
                            180) /
                            Math.PI +
                          (flippedByBaseMapId[id] ? 180 : 0)
                        }deg)`,
                      }}
                    />
                  </g>
                );
              })()}

            {/* live shift of the dragged segment */}
            {offsetDraft &&
              (() => {
                const mid = point(
                  (offsetDraft.x0 + offsetDraft.x1) / 2,
                  offsetDraft.offset
                );
                const sign = offsetDraft.offset > 0 ? "+" : "";
                return (
                  <g transform={`translate(${mid.x}, ${mid.y})`}>
                    <text
                      x={10}
                      y={-10}
                      fontSize={12}
                      fontWeight={700}
                      fontFamily="Roboto, Helvetica, Arial, sans-serif"
                      fill={OFFSET_ZONE_COLOR}
                      stroke={HALO}
                      strokeWidth={3}
                      paintOrder="stroke"
                      style={{ transform: fixedScale, userSelect: "none" }}
                    >
                      {`${sign}${offsetDraft.offset.toFixed(3)} m`}
                    </text>
                  </g>
                );
              })()}
          </g>
        );
      })}

      {/* snap marker of a pose gesture: square on a vertex, circle on a segment */}
      {snapMarker && (
        <g transform={`translate(${snapMarker.x}, ${snapMarker.y})`}>
          <g
            fill="none"
            stroke={OFFSET_ZONE_COLOR}
            strokeWidth={1.5}
            style={{ transform: fixedScale }}
          >
            {snapMarker.type === "VERTEX" ? (
              <rect
                x={-SNAP_MARKER_SIZE}
                y={-SNAP_MARKER_SIZE}
                width={SNAP_MARKER_SIZE * 2}
                height={SNAP_MARKER_SIZE * 2}
              />
            ) : (
              <circle cx={0} cy={0} r={SNAP_MARKER_SIZE} />
            )}
          </g>
        </g>
      )}
    </g>
  );
}
