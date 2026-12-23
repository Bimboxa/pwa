import { useEffect, useMemo, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";

import { Tooltip } from "@mui/material";

import { ANCHOR_NETWORK_STYLE } from "../constants/anchorNetworks";
import deleteAnchorNetworkService from "../services/deleteAnchorNetworkService";
import moveAnchorNetworkPointsService from "../services/moveAnchorNetworkPointsService";
import toggleAnchorNetworkPointService from "../services/toggleAnchorNetworkPointService";
import {
  buildAnchorNetworkSelectionItem,
  selectSelectedAnchorNetworkId,
} from "../utils/anchorNetworkSelection";
import { getAnchorNetworkPath } from "../utils/anchorNetworkGraph";
import computeAnchorNetworkMove, {
  getAnchorNetworkMoveSetup,
} from "../utils/computeAnchorNetworkMove";
import getAnchorNetworkConnections, {
  getConnectedPointMoves,
} from "../utils/getAnchorNetworkConnections";

const HALO = "rgba(255, 255, 255, 0.9)";

// Screen px.
const DRAG_THRESHOLD = 3;
// Safety net: a dropped network stops waiting for its stored position.
const SETTLE_TIMEOUT_MS = 1000;

const toPath = (points, closed) =>
  points.length < 2
    ? ""
    : `M ${points.map((p) => `${p.x} ${p.y}`).join(" L ")}${closed ? " Z" : ""}`;

const isTextTarget = (el) =>
  Boolean(
    el &&
    (el.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))
  );

// World-space layer of the 2D editor: the anchor networks of the scope drawn
// on the displayed base map (`networks` of useAnchorNetworksOnBaseMap),
// mounted OVER every annotation.
// - a network is a dashed graph (straight segments and arcs); a click on its
//   line selects it (shared selection slice) and shows its vertices — filled
//   = locked, hollow = free;
// - click on a vertex: toggles its lock. The locked points tell which
//   branches of the network stay when a point is dragged
//   (getAnchorNetworkMoveSetup);
// - drag of a vertex (not in `readOnly`): rigid-arm move
//   (computeAnchorNetworkMove) — the branches holding a locked point stay,
//   the others follow (translation + rotation), and the vertices of the
//   DISPLAYED annotations lying on the points that move follow them, always
//   (dashed ghosts while dragging). The dragged vertex snaps like a polyline
//   vertex being edited (`interactionLayerRef.computeExternalDragSnap`:
//   vertex / midpoint / segment, axis lock, grid); Shift = ortho constraint
//   from the neighbour of the fixed branch. One transaction + one undo step
//   at drop;
// - Delete / Backspace: removes the selected network.
// Self-contained gesture: pointer capture + getScreenCTM, the editor's pan /
// draw / selection never see it. `interactive: false` (a draw is armed) lets
// the pointer through: the points are then snap targets only.
// Hidden in the captures.
export default function LayerAnchorNetworks2d({
  networks,
  basePose,
  baseMap,
  annotations,
  interactionLayerRef,
  onPointsMoved,
  interactive = true,
  readOnly = false,
}) {
  const dispatch = useDispatch();

  // strings

  const vertexTipS =
    "Glisser pour déplacer · cliquer pour verrouiller / déverrouiller le point";
  const moveErrorS = "Le déplacement du réseau a échoué";

  // data

  const selectedId = useSelector(selectSelectedAnchorNetworkId);
  const gridAngleDeg =
    useSelector((s) => s.mapEditor.orthoSnapAngleOffset) || 0;

  // state

  // Network being dragged: { networkId, pointId, points, moves, from,
  // settling } — `points` = the network after the move, `moves` = the
  // carried annotation vertices ({ [pointId]: {x, y} }), all in base map px.
  const [draft, setDraft] = useState(null);
  const draftRef = useRef(null);
  // { networkId, pointId, index, startClient, before, segments, connections,
  //   excludePointIds, extraSnapPoints, moved }
  const dragRef = useRef(null);
  const worldRef = useRef(null);

  const updateDraft = (next) => {
    draftRef.current = next;
    setDraft(next);
  };

  // A dropped network keeps its drop geometry until the stored one comes
  // back — no jump to the old spot in between.
  useEffect(() => {
    if (!draft?.settling) return undefined;
    const network = networks?.find((n) => n.id === draft.networkId);
    const stored = network?.points.find((p) => p.id === draft.pointId);
    const from = draft.from;
    const moved =
      !stored || Math.hypot(stored.x - from.x, stored.y - from.y) > 1e-6;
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
  }, [draft, networks]);

  // Delete / Backspace removes the selected network.
  useEffect(() => {
    if (!selectedId || readOnly || !interactive) return undefined;
    if (!networks?.some((n) => n.id === selectedId)) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTextTarget(e.target) || dragRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      dispatch(setSelectedItem(null));
      deleteAnchorNetworkService(selectedId);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [selectedId, readOnly, interactive, networks, dispatch]);

  // Ghosts of the annotations deformed by the drag.
  const ghosts = useMemo(() => {
    const moves = draft?.moves;
    if (!moves || draft.settling || Object.keys(moves).length === 0) return [];
    const move = (p) => (p?.id && moves[p.id] ? { ...p, ...moves[p.id] } : p);
    const touched = (pts) => pts?.some((p) => p?.id && moves[p.id]);
    const paths = [];
    (annotations ?? []).forEach((a) => {
      const hit = touched(a.points) || a.cuts?.some((c) => touched(c.points));
      if (!hit) return;
      const closed = a.type === "POLYGON" || Boolean(a.closeLine);
      const d = [
        toPath((a.points ?? []).map(move), closed),
        ...(a.cuts ?? []).map((c) => toPath((c.points ?? []).map(move), true)),
      ]
        .filter(Boolean)
        .join(" ");
      if (d) paths.push({ id: a.id, d });
    });
    return paths;
  }, [draft, annotations]);

  // helpers

  // Pointer → base map px, via the CTM of the basePose group (camera
  // included).
  const toLocal = (e) => {
    const ctm = worldRef.current?.getScreenCTM?.();
    if (!ctm) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      ctm.inverse()
    );
    return { x: pt.x, y: pt.y };
  };

  // Shift: the point stays on a branch of the ortho frame (grid angle)
  // through `origin`.
  const constrainOrtho = (raw, origin) => {
    const a = (gridAngleDeg * Math.PI) / 180;
    const u = { x: Math.cos(a), y: -Math.sin(a) };
    const v = { x: Math.sin(a), y: Math.cos(a) };
    const dx = raw.x - origin.x;
    const dy = raw.y - origin.y;
    const tu = dx * u.x + dy * u.y;
    const tv = dx * v.x + dy * v.y;
    return Math.abs(tu) >= Math.abs(tv)
      ? { x: origin.x + tu * u.x, y: origin.y + tu * u.y }
      : { x: origin.x + tv * v.x, y: origin.y + tv * v.y };
  };

  const endSnap = () => interactionLayerRef?.current?.clearExternalDragSnap?.();

  // handlers

  const handleSelect = (e, network) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (network.id !== selectedId) {
      dispatch(setSelectedItem(buildAnchorNetworkSelectionItem(network.id)));
    }
  };

  const handleVertexDown = (e, network, index) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (readOnly || draftRef.current) return;
    e.preventDefault();
    const before = network.points;
    const segments = network.segments;
    // Only the dragged point and the ones of the moving branches move.
    const { moving, pivot } = getAnchorNetworkMoveSetup(
      before,
      index,
      segments
    );
    const connections = getAnchorNetworkConnections({
      points: before,
      annotations,
    }).filter((c) => moving.has(c.index));
    const extraSnapPoints = [];
    (networks ?? []).forEach((n) => {
      n.points.forEach((p, i) => {
        if (n.id === network.id && moving.has(i)) return;
        extraSnapPoints.push({ x: p.x, y: p.y });
      });
    });
    dragRef.current = {
      networkId: network.id,
      pointId: before[index].id,
      index,
      startClient: { x: e.clientX, y: e.clientY },
      before,
      segments,
      connections,
      excludePointIds: new Set(connections.map((c) => c.pointId)),
      extraSnapPoints,
      // Shift constrains from the neighbour of the fixed branch.
      pivot: pivot === null ? null : before[pivot],
      moved: false,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleVertexMove = (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    if (!drag.moved) {
      const dx = e.clientX - drag.startClient.x;
      const dy = e.clientY - drag.startClient.y;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
    }
    const raw = toLocal(e);
    if (!raw) return;
    let target = raw;
    if (e.shiftKey) {
      endSnap();
      target = constrainOrtho(raw, drag.pivot ?? drag.before[drag.index]);
    } else {
      const snap = interactionLayerRef?.current?.computeExternalDragSnap?.({
        clientX: e.clientX,
        clientY: e.clientY,
        excludePointIds: drag.excludePointIds,
        extraSnapPoints: drag.extraSnapPoints,
      });
      if (snap) target = { x: snap.x, y: snap.y };
    }
    const points = computeAnchorNetworkMove({
      points: drag.before,
      segments: drag.segments,
      index: drag.index,
      target,
    });
    updateDraft({
      networkId: drag.networkId,
      pointId: drag.pointId,
      points,
      moves: getConnectedPointMoves({
        before: drag.before,
        after: points,
        connections: drag.connections,
      }),
      from: drag.before[drag.index],
      settling: false,
    });
  };

  const handleVertexUp = async (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    dragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    endSnap();
    const dropped = draftRef.current;
    if (e.type === "pointercancel") {
      updateDraft(null);
      return;
    }
    // A plain click toggles the lock of the point.
    if (!drag.moved || !dropped) {
      updateDraft(null);
      toggleAnchorNetworkPointService(drag.networkId, drag.pointId);
      return;
    }
    updateDraft({ ...dropped, settling: true });
    try {
      const movedPointIds = await moveAnchorNetworkPointsService({
        networkId: drag.networkId,
        points: dropped.points,
        pointMoves: dropped.moves,
        imageSize: baseMap?.getImageSize?.() ?? baseMap?.image?.imageSize,
      });
      if (movedPointIds.length > 0) {
        await onPointsMoved?.({
          movedPointIds,
          annotationIds: [
            ...new Set(
              drag.connections
                .filter((c) => movedPointIds.includes(c.pointId))
                .map((c) => c.annotationId)
            ),
          ],
        });
        dispatch(triggerAnnotationsUpdate());
      }
    } catch (error) {
      console.error("[anchorNetworks] move failed", error);
      dispatch(setToaster({ message: moveErrorS, severity: "error" }));
      updateDraft(null);
    }
  };

  const stop = (e) => e.stopPropagation();

  // render

  if (!networks?.length || !(basePose?.k > 0)) return null;

  const {
    color,
    selectedColor,
    strokeWidth,
    selectedStrokeWidth,
    dash,
    hitWidth,
    vertexRadius,
    vertexHitRadius,
    ghostColor,
  } = ANCHOR_NETWORK_STYLE;
  const fixedScale = `scale(calc(1 / (var(--map-zoom, 1) * ${basePose.k})))`;
  const isDragging = Boolean(draft) && !draft.settling;
  const pointerEvents = interactive ? "auto" : "none";

  return (
    <g
      ref={worldRef}
      transform={`translate(${basePose.x}, ${basePose.y}) scale(${basePose.k})`}
      style={{ pointerEvents: "none" }}
      data-capture-hide
    >
      {/* ghosts of the annotations following the dragged points */}
      {ghosts.map((ghost) => (
        <path
          key={ghost.id}
          d={ghost.d}
          fill="none"
          stroke={ghostColor}
          strokeWidth={1.25}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {networks.map((network) => {
        const isSelected = network.id === selectedId;
        const points =
          draft?.networkId === network.id ? draft.points : network.points;
        const d = getAnchorNetworkPath(points, network.segments);
        const lineColor = isSelected ? selectedColor : color;
        return (
          <g key={network.id}>
            {/* hit zone of the line */}
            <path
              d={d}
              fill="none"
              stroke="transparent"
              strokeWidth={hitWidth}
              vectorEffect="non-scaling-stroke"
              onPointerDown={(e) => handleSelect(e, network)}
              onMouseDown={stop}
              onClick={stop}
              onDoubleClick={stop}
              style={{ pointerEvents, cursor: "pointer" }}
            >
              <title>{network.name}</title>
            </path>
            {/* white halo, then the dashed chain */}
            <path
              d={d}
              fill="none"
              stroke={HALO}
              strokeWidth={(isSelected ? selectedStrokeWidth : strokeWidth) + 2}
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={d}
              fill="none"
              stroke={lineColor}
              strokeWidth={isSelected ? selectedStrokeWidth : strokeWidth}
              strokeDasharray={dash}
              vectorEffect="non-scaling-stroke"
            />

            {/* vertices of the selected network: filled = locked */}
            {isSelected &&
              points.map((point, index) => (
                <g
                  key={point.id}
                  transform={`translate(${point.x}, ${point.y})`}
                >
                  <Tooltip
                    title={isDragging || readOnly ? "" : vertexTipS}
                    placement="top"
                    enterDelay={600}
                    arrow
                  >
                    <g
                      onPointerDown={(e) => handleVertexDown(e, network, index)}
                      onPointerMove={handleVertexMove}
                      onPointerUp={handleVertexUp}
                      onPointerCancel={handleVertexUp}
                      onMouseDown={stop}
                      onClick={stop}
                      onDoubleClick={stop}
                      style={{
                        transform: fixedScale,
                        pointerEvents,
                        cursor: readOnly
                          ? "default"
                          : isDragging
                            ? "crosshair"
                            : "move",
                      }}
                    >
                      <circle r={vertexHitRadius} fill="transparent" />
                      <circle
                        r={vertexRadius}
                        fill={point.locked ? lineColor : "#fff"}
                        stroke={point.locked ? "#fff" : lineColor}
                        strokeWidth={point.locked ? 1.5 : 2}
                      />
                      {point.locked && (
                        <circle
                          r={vertexRadius + 1.5}
                          fill="none"
                          stroke={lineColor}
                          strokeWidth={1}
                        />
                      )}
                    </g>
                  </Tooltip>
                </g>
              ))}
          </g>
        );
      })}
    </g>
  );
}
