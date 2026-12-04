import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import { Plane, Raycaster, Vector2, Vector3 } from "three";

import { setReferencePointPlacementModeActive } from "Features/threedEditor/threedEditorSlice";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import getUserAxesWorldDirections from "Features/threedEditor/utils/getUserAxesWorldDirections";
import useVertexSnap from "Features/threedDrawing/hooks/useVertexSnap";
import { getMeshAdjacency } from "Features/threedDrawing/services/meshGraphStore";
import findNearestEdgeSnap from "Features/threedDimensions/utils/findNearestEdgeSnap";
import intersectBaseMapPlane from "Features/threedBaseMapMove/utils/intersectBaseMapPlane";

import createReferencePointService from "../services/createReferencePointService";
import { REFERENCE_POINT_STYLE } from "../constants/referencePoints";
import { formatReferencePointCoords } from "../utils/referencePointUserCoords";

const COLOR_VERTEX = "#ff2d8d";
const COLOR_EDGE = "#2e7d32";
const COLOR_PLANE = "#1565c0";
const COLOR_GRID = "#6d4c41";
const COLOR_FREE = "#000000";
const COLOR_CROSS = "#90a4ae";

const SNAP_PX = 12;
const SNAP_CIRCLE_RADIUS_PX = 6;
const SNAP_CIRCLE_STROKE_PX = 2;
// A press that moves further than this is a camera orbit, not a click.
const DRAG_THRESHOLD_PX = 4;

const COLOR_BY_KIND = {
  VERTEX: COLOR_VERTEX,
  EDGE: COLOR_EDGE,
  PLANE: COLOR_PLANE,
  GRID: COLOR_GRID,
  FREE: COLOR_FREE,
};

// 3D placement tool of the reference points (« Point de repère » command),
// mounted while threedEditor.referencePointPlacementMode is active. Modelled
// on the origin phase of « Orienter le repère » (threedAxesPlacement).
// - pointer move: the point under the cursor, by priority — vertex snap on
//   every snappable object (existing reference points included) → closest
//   point on an edge → hit on a base map image plane (cross helper along the
//   user axes) → node of the ground grid (when shown) → free point on the
//   horizontal plane of the user frame origin. Shown as a snap ring, the
//   ghost of the mark and the live X / Y / Z readout.
// - click (no drag): creates the reference point there; the tool stays armed.
// - Escape: exits the tool.
// Helpers are screen-space SVG; the click handling lives here too (one
// effect, the snap under the cursor is local state).
export default function ReferencePointPlacementOverlayThreed() {
  const dispatch = useDispatch();
  const store = useStore();

  // data

  const active = useSelector(
    (s) => s.threedEditor.referencePointPlacementMode.active
  );
  const yawDeg = useSelector((s) => s.threedEditor.axesSettings.yawDeg);
  const axesOrigin = useSelector((s) => s.threedEditor.axesSettings.origin);
  const frameRef = useRef({ yawDeg, axesOrigin });
  frameRef.current = { yawDeg, axesOrigin };

  const { findNearestSnap } = useVertexSnap({ active });

  const snapCircleRef = useRef(null);
  const ghostRef = useRef(null);
  const crossARef = useRef(null);
  const crossBRef = useRef(null);
  const labelRef = useRef(null);

  useEffect(() => {
    if (!active) return undefined;
    const editor = getActiveThreedEditor();
    const dom = editor?.sceneManager?.renderer?.domElement;
    const camera = editor?.sceneManager?.camera;
    if (!dom || !camera) return undefined;

    const ndc = new Vector2();
    const raycaster = new Raycaster();
    const horizontalPlane = new Plane();
    const planeHit = new Vector3();
    const anchor = new Vector3();
    const UP = new Vector3(0, 1, 0);

    let lastSnap = null;
    let downPos = null;
    let isDragging = false;
    let creating = false;

    function toScreen(worldPos, rect) {
      const projected = worldPos.clone().project(camera);
      if (projected.z < -1 || projected.z > 1) return null;
      return {
        sx: ((projected.x + 1) / 2) * rect.width,
        sy: ((1 - projected.y) / 2) * rect.height,
      };
    }

    function hideAll() {
      [snapCircleRef, ghostRef, crossARef, crossBRef, labelRef].forEach((r) => {
        if (r.current) r.current.style.display = "none";
      });
    }

    function updateCross(target, rect) {
      const show = target?.kind === "PLANE" && target.axisA && target.axisB;
      [
        [crossARef, target?.axisA],
        [crossBRef, target?.axisB],
      ].forEach(([ref, axis]) => {
        const el = ref.current;
        if (!el) return;
        const a = show ? toScreen(axis[0], rect) : null;
        const b = show ? toScreen(axis[1], rect) : null;
        if (!a || !b) {
          el.style.display = "none";
          return;
        }
        el.setAttribute("x1", a.sx);
        el.setAttribute("y1", a.sy);
        el.setAttribute("x2", b.sx);
        el.setAttribute("y2", b.sy);
        el.style.display = "block";
      });
    }

    function computeTarget(canvasSize) {
      const vertexSnap = findNearestSnap(ndc, camera, canvasSize, SNAP_PX);
      if (vertexSnap) return { position: vertexSnap.position, kind: "VERTEX" };

      const edgeSnap = findNearestEdgeSnap(
        getMeshAdjacency(),
        ndc,
        camera,
        canvasSize,
        SNAP_PX
      );
      if (edgeSnap) return { position: edgeSnap.position, kind: "EDGE" };

      const planeTarget = intersectBaseMapPlane(editor, ndc, camera, {
        axes: getUserAxesWorldDirections(frameRef.current.yawDeg),
      });
      if (planeTarget) {
        return {
          position: planeTarget.position,
          kind: "PLANE",
          axisA: planeTarget.axisA,
          axisB: planeTarget.axisB,
        };
      }

      const gridSnap = editor.sceneManager?.groundGridManager?.findSnap?.(
        ndc,
        camera,
        canvasSize
      );
      if (gridSnap?.position) {
        return { position: gridSnap.position, kind: "GRID" };
      }

      const [ox, oy, oz] = frameRef.current.axesOrigin ?? [0, 0, 0];
      anchor.set(ox, oy, oz);
      raycaster.setFromCamera(ndc, camera);
      horizontalPlane.setFromNormalAndCoplanarPoint(UP, anchor);
      if (raycaster.ray.intersectPlane(horizontalPlane, planeHit)) {
        return { position: planeHit.clone(), kind: "FREE" };
      }
      return null;
    }

    function onPointerMove(e) {
      if (downPos) {
        const dx = Math.abs(e.clientX - downPos.x);
        const dy = Math.abs(e.clientY - downPos.y);
        if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) isDragging = true;
      }
      const rect = dom.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const canvasSize = { width: rect.width, height: rect.height };

      lastSnap = computeTarget(canvasSize);
      const screen = lastSnap ? toScreen(lastSnap.position, rect) : null;
      if (!screen) {
        hideAll();
        return;
      }
      const circle = snapCircleRef.current;
      if (circle) {
        circle.setAttribute("cx", screen.sx);
        circle.setAttribute("cy", screen.sy);
        circle.style.stroke = COLOR_BY_KIND[lastSnap.kind] ?? COLOR_FREE;
        // A free point shows the bare ghost, no snap ring.
        circle.style.display = lastSnap.kind === "FREE" ? "none" : "block";
      }
      const ghost = ghostRef.current;
      if (ghost) {
        ghost.setAttribute(
          "transform",
          `translate(${screen.sx}, ${screen.sy})`
        );
        ghost.style.display = "block";
      }
      const label = labelRef.current;
      if (label) {
        label.textContent = formatReferencePointCoords(lastSnap.position);
        label.setAttribute("x", screen.sx + 16);
        label.setAttribute("y", screen.sy + 22);
        label.style.display = "block";
      }
      updateCross(lastSnap, rect);
    }

    function onPointerLeave() {
      lastSnap = null;
      hideAll();
    }

    function onPointerDown(e) {
      if (e.button !== 0) return;
      downPos = { x: e.clientX, y: e.clientY };
      isDragging = false;
    }

    async function onPointerUp(e) {
      if (e.button !== 0) return;
      const wasDrag = isDragging;
      const hadDown = Boolean(downPos);
      downPos = null;
      isDragging = false;
      if (!hadDown || wasDrag || creating) return;
      const position = lastSnap?.position;
      if (!position) return;
      const state = store.getState();
      const projectId = state.projects.selectedProjectId;
      const scopeId = state.scopes.selectedScopeId;
      if (!projectId || !scopeId) return;
      creating = true;
      try {
        await createReferencePointService({
          projectId,
          scopeId,
          position: { x: position.x, y: position.y, z: position.z },
        });
      } catch (error) {
        console.error("[referencePoints] creation failed", error);
      } finally {
        creating = false;
      }
    }

    function onPointerCancel() {
      downPos = null;
      isDragging = false;
    }

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== "Escape") return;
      dispatch(setReferencePointPlacementModeActive(false));
    }

    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerleave", onPointerLeave);
    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointercancel", onPointerCancel);
    // Capture phase, like the other 3D tool modes: Escape must reach this
    // mode before the window-scoped shortcuts of the other features.
    window.addEventListener("keydown", onKeyDown, true);
    const previousCursor = dom.style.cursor;
    dom.style.cursor = "crosshair";
    return () => {
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerleave", onPointerLeave);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown, true);
      dom.style.cursor = previousCursor;
    };
  }, [active, findNearestSnap, dispatch, store]);

  // render

  if (!active) return null;

  const { ringRadius, armLength, color } = REFERENCE_POINT_STYLE;

  return (
    <svg
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 5,
      }}
    >
      <line
        ref={crossARef}
        stroke={COLOR_CROSS}
        strokeWidth="1.5"
        strokeDasharray="5 4"
        style={{ display: "none" }}
      />
      <line
        ref={crossBRef}
        stroke={COLOR_CROSS}
        strokeWidth="1.5"
        strokeDasharray="5 4"
        style={{ display: "none" }}
      />
      <g
        ref={ghostRef}
        fill="none"
        stroke={color}
        strokeWidth="1"
        opacity="0.75"
        style={{ display: "none" }}
      >
        <line x1={-armLength} y1={0} x2={armLength} y2={0} />
        <line x1={0} y1={-armLength} x2={0} y2={armLength} />
        <circle cx={0} cy={0} r={ringRadius} />
      </g>
      <circle
        ref={snapCircleRef}
        r={SNAP_CIRCLE_RADIUS_PX + 3}
        strokeWidth={SNAP_CIRCLE_STROKE_PX}
        fill="none"
        style={{ display: "none" }}
      />
      <text
        ref={labelRef}
        fontSize="12"
        fontWeight="600"
        fill="#212121"
        stroke="#ffffff"
        strokeWidth="3"
        paintOrder="stroke"
        style={{ display: "none", fontVariantNumeric: "tabular-nums" }}
      />
    </svg>
  );
}
