import { useEffect, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  selectSelectedItems,
  setSelectedItem,
} from "Features/selection/selectionSlice";
import {
  addTraceBreakpoint,
  moveTraceBreakpoint,
  setSelectedTraceSegment,
} from "../baseMapTracesSlice";

import createOffsetZoneBandService from "../services/createOffsetZoneBandService";
import splitOffsetZoneBandService from "../services/splitOffsetZoneBandService";
import updateOffsetZoneBandEdgesService from "../services/updateOffsetZoneBandEdgesService";
import updateOffsetZoneOffsetService from "Features/offsetZones/services/updateOffsetZoneOffsetService";

import { OFFSET_ZONE_COLOR } from "Features/offsetZones/utils/offsetZonePredicates";
import getBestSnap from "Features/mapEditor/utils/getBestSnap";

import { MIN_SEGMENT } from "../utils/buildTraceSegments";
import getBaseMapPoseFromTraceGesture from "../utils/getBaseMapPoseFromTraceGesture";
import { getTracePoint } from "../utils/getBaseMapTrace";

const HALO = "rgba(255, 255, 255, 0.85)";
const LOCKED_COLOR = "#9e9e9e";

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
// - click: selects the base map (BASE_MAP item) and the clicked segment; the
//   selected trace shows its two end vertices and its breakpoints;
// - double-click on a segment: adds a breakpoint (splits an offset band, or
//   adds a session point on the base line);
// - drag of a segment: shifts it along the normal of the base map — on
//   release an offset zone (full-height band) is created or its `zoneOffset`
//   updated. The whole, uncut trace moves the base map instead;
// - drag of a breakpoint: slides it along the trace (edges of the bands);
// - drag of an end vertex: turns the base map about the other end (Shift:
//   45° steps); drag of the name: moves it. Not when the pose is driven by a
//   section mark (`poseLocked`).
// Self-contained gestures (pointer capture + getScreenCTM), as in
// LayerReferencePoints2d: the editor's pan / draw / selection never see them.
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
      dragRef.current = null;
      draftRef.current = null;
      setDraft(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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

  const snapPoint = (p, sources, scale) =>
    getBestSnap(p, sources, SNAP_THRESHOLD / scale, SNAP_MODES);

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
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleSegmentPointerDown = (e, entry, seg) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (entry.baseMap.id !== selectedBaseMapId) {
      selectTrace(entry);
      selectSegment(entry, seg);
      return;
    }
    if (draftRef.current) return;
    let type = "OFFSET";
    if (seg.kind === "BASE" && isWholeTrace(entry)) type = "TRANSLATE";
    if (readOnly || (type === "TRANSLATE" && entry.poseLocked)) type = "CLICK";
    startDrag(e, { type, entry, seg });
  };

  const handleLabelPointerDown = (e, entry) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (entry.baseMap.id !== selectedBaseMapId) {
      selectTrace(entry);
      selectSegment(entry, null);
      return;
    }
    if (draftRef.current || readOnly || entry.poseLocked) return;
    startDrag(e, { type: "TRANSLATE", entry, seg: null });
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
    if (draftRef.current || readOnly) return;
    startDrag(e, { type: "BREAKPOINT", entry, breakpoint });
  };

  const handlePointerMove = (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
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
      return;
    }

    if (drag.type === "TRANSLATE") {
      let a = { x: trace.a.x + delta.x, y: trace.a.y + delta.y };
      let b = { x: trace.b.x + delta.x, y: trace.b.y + delta.y };
      // One end of the trace snaps on the plan, the other follows.
      let snap = snapPoint(a, drag.sources, local.scale);
      let fix = snap ? { x: snap.x - a.x, y: snap.y - a.y } : null;
      if (!snap) {
        snap = snapPoint(b, drag.sources, local.scale);
        fix = snap ? { x: snap.x - b.x, y: snap.y - b.y } : null;
      }
      if (fix) {
        a = { x: a.x + fix.x, y: a.y + fix.y };
        b = { x: b.x + fix.x, y: b.y + fix.y };
      }
      updateDraft({ type: "POSE", baseMapId, a, b, snap });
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

  const handlePointerUp = async (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    dragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const dropped = draftRef.current;
    if (e.type === "pointercancel") {
      updateDraft(null);
      return;
    }
    if (!drag.moved || !dropped) {
      updateDraft(null);
      // A click on a segment selects it.
      if (!drag.moved && drag.seg) selectSegment(drag.entry, drag.seg);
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

  const handleSegmentDoubleClick = async (e, entry, seg) => {
    e.stopPropagation();
    if (readOnly || seg.kind === "ZONE") return;
    if (entry.baseMap.id !== selectedBaseMapId) return;
    const local = toLocal(e);
    if (!local) return;
    const x = getAbscissa(entry.trace, local);
    if (x - seg.x0 < MIN_SEGMENT || seg.x1 - x < MIN_SEGMENT) return;
    // The split segment is no longer the one selected.
    dispatch(setSelectedTraceSegment(null));
    if (seg.kind === "BAND") {
      await splitOffsetZoneBandService({ zoneId: seg.zoneId, x, dispatch });
    } else {
      dispatch(addTraceBreakpoint({ baseMapId: entry.baseMap.id, x }));
    }
  };

  const stop = (e) => e.stopPropagation();

  // render

  if (!traces?.length || !(basePose?.k > 0)) return null;

  const fixedScale = `scale(calc(1 / (var(--map-zoom, 1) * ${basePose.k})))`;
  const isDragging = Boolean(draft) && !draft.settling;
  const pointerEvents = interactive ? "auto" : "none";
  const gestureProps = {
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerUp,
    onMouseDown: stop,
    onClick: stop,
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
        const isSelected = id === selectedBaseMapId;
        const drawn = applyDraft(entry, draft);
        const point = (t, offset = 0) => getTracePoint(drawn, t, offset);
        const chain = drawn.segments.filter((s) => s.kind !== "ZONE");
        const whole = isWholeTrace(entry);
        const canMove = isSelected && !readOnly && !entry.poseLocked;
        const selectedKey =
          isSelected && selectedSegment?.baseMapId === id
            ? selectedSegment.key
            : null;

        // Steps between two consecutive segments, and at both ends.
        const connectors = [];
        chain.forEach((seg, index) => {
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
                      cursor: isSelected && !readOnly ? "move" : "pointer",
                    },
                    onPointerDown: (e) =>
                      handleSegmentPointerDown(e, entry, seg),
                    onDoubleClick: (e) =>
                      handleSegmentDoubleClick(e, entry, seg),
                    ...gestureProps,
                  })}
                </g>
              );
            })}

            {/* name of the base map: selects, and moves once selected */}
            <g transform={`translate(${labelAnchor.x}, ${labelAnchor.y})`}>
              <text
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
                onDoubleClick={stop}
                {...gestureProps}
                style={{
                  transform: fixedScale,
                  userSelect: "none",
                  pointerEvents,
                  cursor: canMove ? "move" : "pointer",
                }}
              >
                {entry.baseMap.name}
              </text>
            </g>

            {/* vertices of the selected trace: breakpoints, then both ends */}
            {isSelected &&
              drawn.breakpoints.map((bp) => {
                const p = point(bp.x);
                return (
                  <g key={bp.key} transform={`translate(${p.x}, ${p.y})`}>
                    <rect
                      x={-VERTEX_SIZE}
                      y={-VERTEX_SIZE}
                      width={VERTEX_SIZE * 2}
                      height={VERTEX_SIZE * 2}
                      fill="#fff"
                      stroke={OFFSET_ZONE_COLOR}
                      strokeWidth={1.5}
                      onPointerDown={(e) =>
                        handleBreakpointPointerDown(
                          e,
                          entry,
                          entry.breakpoints.find((b) => b.key === bp.key)
                        )
                      }
                      onDoubleClick={stop}
                      {...gestureProps}
                      style={{
                        transform: fixedScale,
                        pointerEvents,
                        cursor: readOnly ? "default" : "ew-resize",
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
                      onDoubleClick={stop}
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

      {/* snap marker of a pose drag: square on a vertex, circle on a segment */}
      {isDragging && draft.snap && (
        <g transform={`translate(${draft.snap.x}, ${draft.snap.y})`}>
          <g
            fill="none"
            stroke={OFFSET_ZONE_COLOR}
            strokeWidth={1.5}
            style={{ transform: fixedScale }}
          >
            {draft.snap.type === "VERTEX" ? (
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
