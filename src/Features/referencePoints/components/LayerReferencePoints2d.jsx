import { useEffect, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setSelectedItem } from "Features/selection/selectionSlice";

import { Tooltip } from "@mui/material";

import useDropReferencePoint2d from "../hooks/useDropReferencePoint2d";
import {
  REFERENCE_POINT_STYLE,
  REFERENCE_POINTS_SNAP_ID,
} from "../constants/referencePoints";
import getReferencePointTooltip from "../utils/getReferencePointTooltip";
import {
  buildReferencePointSelectionItem,
  selectSelectedReferencePointId,
} from "../utils/referencePointSelection";

import useEditorGrid from "Features/editorGrid/hooks/useEditorGrid";
import getDisplayedGrid from "Features/editorGrid/utils/getDisplayedGrid";
import getGridSnap from "Features/editorGrid/utils/getGridSnap";
import getBestSnap from "Features/mapEditor/utils/getBestSnap";

const HALO = "rgba(255, 255, 255, 0.85)";

// Screen px.
const DRAG_THRESHOLD = 3;
const SNAP_THRESHOLD = 12;
const SNAP_MARKER_SIZE = 9;
// Safety net: a dropped mark stops waiting for its new position after this.
const SETTLE_TIMEOUT_MS = 1000;

const SNAP_MODES = { vertex: true, midpoint: false, projection: true };

// World-space layer of the 2D editor: the reference points of the scope
// (« Point de repère » command), each at its orthogonal projection on the
// displayed base map (`items` of useReferencePointsOnBaseMap). A thin cross
// hair with a small ring and the name of the point, at a fixed screen size.
// - hover: tooltip « Point de repère — R1 » (+ the distance to the plane
//   when the point does not lie on this base map);
// - click: selects it (shared selection slice) → PopperReferencePoint;
// - drag, once selected (not in `readOnly`): moves the mark over the plan,
//   crosshair cursor. Within the snap radius only, it snaps on the vertices
//   / segments of the displayed `annotations` and on the other reference
//   points, else on a node of the editor grid when it is displayed
//   (« Grille » command); anywhere else the mark follows the pointer. On drop
//   (useDropReferencePoint2d): the point moves — or, when its position is
//   locked, the base map moves under it. Self-contained gesture: pointer
//   capture + getScreenCTM, the editor's pan / draw / selection never see it.
// `interactive: false` (a draw is armed) lets the pointer through: the marks
// are then snap targets of the drawing, not click targets.
// Hidden in the captures.
export default function LayerReferencePoints2d({
  items,
  basePose,
  baseMap,
  annotations,
  interactive = true,
  readOnly = false,
}) {
  const dispatch = useDispatch();

  // data

  const selectedId = useSelector(selectSelectedReferencePointId);
  const dropReferencePoint2d = useDropReferencePoint2d(baseMap);
  const editorGrid = useEditorGrid();
  const gridAngleDeg =
    useSelector((s) => s.mapEditor.orthoSnapAngleOffset) || 0;

  // state

  // Mark being dragged: { id, x, y, snapType, fromPx, settling } in the pixel frame
  // of the base map. `settling` = dropped, waiting for the stored position.
  const [draft, setDraft] = useState(null);
  const draftRef = useRef(null);
  const dragRef = useRef(null); // { id, startClient, offset, fromPx, sources, moved }
  const worldRef = useRef(null);

  const updateDraft = (next) => {
    draftRef.current = next;
    setDraft(next);
  };

  // A dropped mark keeps its drop position until the stored one (point or
  // base map) comes back — no jump to the old spot in between.
  useEffect(() => {
    if (!draft?.settling) return undefined;
    const item = items?.find((it) => it.point.id === draft.id);
    const from = draft.fromPx;
    const moved =
      !item || Math.hypot(item.px.x - from.x, item.px.y - from.y) > 1e-6;
    if (moved) {
      draftRef.current = null;
      setDraft(null);
      return undefined;
    }
    const timer = setTimeout(() => {
      draftRef.current = null;
      setDraft(null);
    }, SETTLE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [draft, items]);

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

  // Snap targets of a drag: the displayed annotations + the other marks.
  const getSnapSources = (pointId) => {
    const others = (items ?? [])
      .filter((it) => it.point.id !== pointId)
      .map((it) => ({ x: it.px.x, y: it.px.y }));
    const sources = annotations ? [...annotations] : [];
    if (others.length > 0) {
      sources.push({ id: REFERENCE_POINTS_SNAP_ID, _snapPoints: others });
    }
    return sources;
  };

  // Snap of a dragged mark, by priority: vertex, segment, editor grid node —
  // each one only within `threshold` (base map px). null = free move.
  // `scale` = screen px per base map px.
  const getDragSnap = (raw, sources, scale) => {
    const threshold = SNAP_THRESHOLD / scale;
    // The projection of getBestSnap is a fallback without threshold (the
    // nearest segment always wins): keep it only when it is near enough.
    const snap = getBestSnap(raw, sources, threshold, SNAP_MODES);
    if (snap) {
      const distance = Math.hypot(snap.x - raw.x, snap.y - raw.y);
      if (distance <= threshold) return snap;
    }
    if (!editorGrid?.enabled) return null;
    const meterByPx = baseMap?.getMeterByPx?.() ?? baseMap?.meterByPx;
    if (!(meterByPx > 0)) return null;
    // Same grid as the one drawn (LayerEditorGrid).
    const displayed = getDisplayedGrid({
      stepM: editorGrid.stepM,
      dynamic: editorGrid.dynamic,
      pxPerMeter: scale / meterByPx,
    });
    if (!displayed) return null;
    const node = getGridSnap({
      point: raw,
      cellPx: displayed.stepM / meterByPx,
      angleDeg: gridAngleDeg,
      imageSize: baseMap?.getImageSize?.(),
      threshold,
    });
    return node ? { ...node, type: "GRID" } : null;
  };

  // handlers

  const handlePointerDown = (e, point, px) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (point.id !== selectedId) {
      dispatch(setSelectedItem(buildReferencePointSelectionItem(point.id)));
      return;
    }
    if (readOnly || draftRef.current) return;
    const local = toLocal(e);
    if (!local) return;
    e.preventDefault();
    dragRef.current = {
      id: point.id,
      startClient: { x: e.clientX, y: e.clientY },
      offset: { x: px.x - local.x, y: px.y - local.y },
      fromPx: { x: px.x, y: px.y },
      sources: getSnapSources(point.id),
      moved: false,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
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
    const local = toLocal(e);
    if (!local) return;
    const raw = { x: local.x + drag.offset.x, y: local.y + drag.offset.y };
    const snap = getDragSnap(raw, drag.sources, local.scale);
    updateDraft({
      id: drag.id,
      x: snap ? snap.x : raw.x,
      y: snap ? snap.y : raw.y,
      snapType: snap?.type ?? null,
      fromPx: drag.fromPx,
      settling: false,
    });
  };

  const handlePointerUp = async (e, point) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    dragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const dropped = draftRef.current;
    if (!drag.moved || !dropped || e.type === "pointercancel") {
      updateDraft(null);
      return;
    }
    updateDraft({ ...dropped, snapType: null, settling: true });
    const target = await dropReferencePoint2d(point, drag.fromPx, {
      x: dropped.x,
      y: dropped.y,
    });
    // Nothing written (zero move, failure): back to the stored position.
    if (!target && draftRef.current?.settling) updateDraft(null);
  };

  const stop = (e) => e.stopPropagation();

  // render

  if (!items?.length || !(basePose?.k > 0)) return null;

  const { ringRadius, armLength, strokeWidth, labelFontSize, hitRadius } =
    REFERENCE_POINT_STYLE;
  const fixedScale = `scale(calc(1 / (var(--map-zoom, 1) * ${basePose.k})))`;
  const isDragging = Boolean(draft) && !draft.settling;

  return (
    <g
      ref={worldRef}
      transform={`translate(${basePose.x}, ${basePose.y}) scale(${basePose.k})`}
      style={{ pointerEvents: "none" }}
      data-capture-hide
    >
      {items.map(({ point, px }) => {
        const isSelected = point.id === selectedId;
        const isDraft = draft?.id === point.id;
        const pos = isDraft ? draft : px;
        const canDrag = isSelected && !readOnly;
        const color = isSelected
          ? REFERENCE_POINT_STYLE.selectedColor
          : REFERENCE_POINT_STYLE.color;
        const width = isSelected ? strokeWidth * 1.75 : strokeWidth;
        const mark = (stroke, w) => (
          <g fill="none" stroke={stroke} strokeWidth={w}>
            <line x1={-armLength} y1={0} x2={armLength} y2={0} />
            <line x1={0} y1={-armLength} x2={0} y2={armLength} />
            <circle cx={0} cy={0} r={ringRadius} />
          </g>
        );
        return (
          <g key={point.id} transform={`translate(${pos.x}, ${pos.y})`}>
            <Tooltip
              title={
                isDraft
                  ? ""
                  : getReferencePointTooltip(point, { offset: px.offset })
              }
              placement="top"
              arrow
            >
              <g
                onPointerDown={(e) => handlePointerDown(e, point, px)}
                onPointerMove={handlePointerMove}
                onPointerUp={(e) => handlePointerUp(e, point)}
                onPointerCancel={(e) => handlePointerUp(e, point)}
                onMouseDown={stop}
                onClick={stop}
                onDoubleClick={stop}
                style={{
                  transform: fixedScale,
                  pointerEvents: interactive ? "auto" : "none",
                  cursor:
                    isDraft && isDragging
                      ? "crosshair"
                      : canDrag
                        ? "move"
                        : "pointer",
                }}
              >
                {/* hit zone */}
                <circle cx={0} cy={0} r={hitRadius} fill="transparent" />
                {/* white halo, then the thin mark */}
                {mark(HALO, width + 2)}
                {mark(color, width)}
                <text
                  x={ringRadius + 4}
                  y={-ringRadius - 3}
                  fontSize={labelFontSize}
                  fontWeight={600}
                  fontFamily="Roboto, Helvetica, Arial, sans-serif"
                  fill={color}
                  stroke={HALO}
                  strokeWidth={3}
                  paintOrder="stroke"
                  style={{ userSelect: "none" }}
                >
                  {point.name}
                </text>
              </g>
            </Tooltip>
          </g>
        );
      })}

      {/* snap marker of the drag: square on a vertex, circle on a segment,
          diamond on a grid node */}
      {isDragging && draft.snapType && (
        <g transform={`translate(${draft.x}, ${draft.y})`}>
          <g
            fill="none"
            stroke={REFERENCE_POINT_STYLE.color}
            strokeWidth={1.5}
            style={{ transform: fixedScale }}
          >
            {draft.snapType === "VERTEX" ? (
              <rect
                x={-SNAP_MARKER_SIZE}
                y={-SNAP_MARKER_SIZE}
                width={SNAP_MARKER_SIZE * 2}
                height={SNAP_MARKER_SIZE * 2}
              />
            ) : draft.snapType === "GRID" ? (
              <rect
                x={-SNAP_MARKER_SIZE / 2}
                y={-SNAP_MARKER_SIZE / 2}
                width={SNAP_MARKER_SIZE}
                height={SNAP_MARKER_SIZE}
                transform="rotate(45)"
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
