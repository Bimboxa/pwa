import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import { Quaternion, Vector2, Vector3 } from "three";

import { setBaseMapPointHeightPick } from "Features/baseMaps/baseMapsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { setBaseMapPointHeightModeActive } from "Features/threedEditor/threedEditorSlice";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import getUserAxesWorldDirections from "Features/threedEditor/utils/getUserAxesWorldDirections";
import useDrawingPreferredBaseMapId from "Features/threedDrawing/hooks/useDrawingPreferredBaseMapId";
import useVertexSnap from "Features/threedDrawing/hooks/useVertexSnap";
import { getMeshAdjacency } from "Features/threedDrawing/services/meshGraphStore";
import computeSnapTarget from "Features/threedDrawing/utils/computeSnapTarget";
import findNearestEdgeSnap from "Features/threedDimensions/utils/findNearestEdgeSnap";
import intersectBaseMapPlane from "Features/threedBaseMapMove/utils/intersectBaseMapPlane";

import { NO_BASE_MAP_UNDER_CURSOR_MESSAGE } from "../constants/baseMapPointHeight";

const COLOR_VERTEX = "#ff2d8d";
const COLOR_EDGE = "#2e7d32";
const COLOR_PLANE = "#1565c0";
const COLOR_GRID = "#6d4c41";
const COLOR_CROSS = "#90a4ae";
const COLOR_LOCK = "#ff1744";

const SNAP_CIRCLE_RADIUS_PX = 9;
const SNAP_CIRCLE_STROKE_PX = 2;
// A press that moves further than this is a camera orbit, not a click.
const DRAG_THRESHOLD_PX = 4;

const COLOR_BY_KIND = {
  VERTEX: COLOR_VERTEX,
  EDGE: COLOR_EDGE,
  PLANE: COLOR_PLANE,
  GRID: COLOR_GRID,
};

// 3D pick of the « Altitude d'un point du fond de plan » command, mounted
// while threedEditor.baseMapPointHeightMode is active.
// - pointer move: the base map plane under the cursor (intersectBaseMapPlane)
//   hosts the point; on it, the point is resolved like the first point of a
//   3D drawing (computeSnapTarget: vertex → edge / midpoint → grid node →
//   plane hit refined by the alignment with the other vertices), every
//   candidate being LOCKED to that plane — a vertex above the plan is no
//   target. Shown as a snap ring and the cross helper of the plane. No base
//   map under the cursor: no target.
// - click (no drag): hands { baseMapId, worldY } to DialogBaseMapPointHeight
//   (worldY: the current absolute altitude of the point); with no base map
//   under the cursor, an error toast. The mode stays armed.
// - Escape: exits the mode.
// Everything stands down while the dialog is open.
export default function BaseMapPointHeightOverlayThreed() {
  const dispatch = useDispatch();
  const store = useStore();

  // data

  const active = useSelector(
    (s) => s.threedEditor.baseMapPointHeightMode.active
  );
  const yawDeg = useSelector((s) => s.threedEditor.axesSettings.yawDeg);
  const yawDegRef = useRef(yawDeg);
  yawDegRef.current = yawDeg;

  const preferredBaseMapId = useDrawingPreferredBaseMapId();
  const preferredBaseMapIdRef = useRef(preferredBaseMapId);
  preferredBaseMapIdRef.current = preferredBaseMapId;

  const { findNearestSnap } = useVertexSnap({ active });

  const snapCircleRef = useRef(null);
  const crossARef = useRef(null);
  const crossBRef = useRef(null);

  useEffect(() => {
    if (!active) return undefined;
    const editor = getActiveThreedEditor();
    const dom = editor?.sceneManager?.renderer?.domElement;
    const camera = editor?.sceneManager?.camera;
    if (!dom || !camera) return undefined;

    const ndc = new Vector2();
    const groupQuaternion = new Quaternion();

    // { position, kind, baseMapId, axisA?, axisB?, lockedAxes? } | null
    let lastTarget = null;
    let downPos = null;
    let isDragging = false;

    function isDialogOpen() {
      return Boolean(store.getState().baseMaps.baseMapPointHeightPick);
    }

    function toScreen(worldPos, rect) {
      const projected = worldPos.clone().project(camera);
      if (projected.z < -1 || projected.z > 1) return null;
      return {
        sx: ((projected.x + 1) / 2) * rect.width,
        sy: ((1 - projected.y) / 2) * rect.height,
      };
    }

    function hideAll() {
      [snapCircleRef, crossARef, crossBRef].forEach((r) => {
        if (r.current) r.current.style.display = "none";
      });
    }

    function renderHelpers(rect) {
      const screen = lastTarget ? toScreen(lastTarget.position, rect) : null;
      if (!screen) {
        hideAll();
        return;
      }
      const circle = snapCircleRef.current;
      if (circle) {
        circle.setAttribute("cx", screen.sx);
        circle.setAttribute("cy", screen.sy);
        circle.style.stroke = COLOR_BY_KIND[lastTarget.kind] ?? COLOR_PLANE;
        circle.style.display = "block";
      }
      const showCross = Boolean(lastTarget.axisA && lastTarget.axisB);
      [
        [crossARef, lastTarget.axisA, lastTarget.lockedAxes?.A],
        [crossBRef, lastTarget.axisB, lastTarget.lockedAxes?.B],
      ].forEach(([ref, axis, locked]) => {
        const el = ref.current;
        if (!el) return;
        const a = showCross ? toScreen(axis[0], rect) : null;
        const b = showCross ? toScreen(axis[1], rect) : null;
        if (!a || !b) {
          el.style.display = "none";
          return;
        }
        el.setAttribute("x1", a.sx);
        el.setAttribute("y1", a.sy);
        el.setAttribute("x2", b.sx);
        el.setAttribute("y2", b.sy);
        el.style.stroke = locked ? COLOR_LOCK : COLOR_CROSS;
        el.style.display = "block";
      });
    }

    function computeTarget(canvasSize) {
      const snapAxes = getUserAxesWorldDirections(yawDegRef.current).map(
        (a) => ({ key: a.key, dir: a.dir })
      );
      // The base map under the cursor hosts the point.
      const planHit = intersectBaseMapPlane(editor, ndc, camera, {
        preferredBaseMapId: preferredBaseMapIdRef.current,
        axes: snapAxes,
      });
      if (!planHit) return null;
      // Its plane (the image is a PlaneGeometry in the group's local XY).
      planHit.group.getWorldQuaternion(groupQuaternion);
      const lockedPlane = {
        point: planHit.position,
        normal: new Vector3(0, 0, 1).applyQuaternion(groupQuaternion),
      };
      // The cascade of the FIRST point of a 3D drawing, bound to that plane.
      const snap = computeSnapTarget({
        mouseNdc: ndc,
        camera,
        canvasSize,
        lastVertex: undefined,
        inProgressPolyline: [],
        findNearestVertex: (mNdc, cam, sz, options) =>
          findNearestSnap(mNdc, cam, sz, undefined, options),
        findNearestEdge: (mNdc, cam, sz, options) =>
          findNearestEdgeSnap(
            getMeshAdjacency(),
            mNdc,
            cam,
            sz,
            undefined,
            options
          ),
        intersectPlane: () => planHit,
        alignAdjacency: getMeshAdjacency(),
        lockedPlane,
        axes: snapAxes,
        findGridNode: (mNdc, cam, sz) =>
          editor.sceneManager?.groundGridManager?.findSnap?.(mNdc, cam, sz) ??
          null,
      });
      if (snap?.position) return { ...snap, baseMapId: planHit.baseMapId };
      return {
        position: planHit.position,
        kind: "PLANE",
        baseMapId: planHit.baseMapId,
        axisA: planHit.axisA,
        axisB: planHit.axisB,
      };
    }

    function updateTargetFromEvent(e) {
      const rect = dom.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      lastTarget = computeTarget({ width: rect.width, height: rect.height });
      renderHelpers(rect);
    }

    function onPointerMove(e) {
      if (downPos) {
        const dx = Math.abs(e.clientX - downPos.x);
        const dy = Math.abs(e.clientY - downPos.y);
        if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) isDragging = true;
      }
      if (isDialogOpen()) return;
      updateTargetFromEvent(e);
    }

    function onPointerLeave() {
      lastTarget = null;
      hideAll();
    }

    function onPointerDown(e) {
      if (e.button !== 0) return;
      downPos = { x: e.clientX, y: e.clientY };
      isDragging = false;
    }

    function onPointerUp(e) {
      if (e.button !== 0) return;
      const wasDrag = isDragging;
      const hadDown = Boolean(downPos);
      downPos = null;
      isDragging = false;
      if (!hadDown || wasDrag || isDialogOpen()) return;
      // The camera may have moved since the last pointer move.
      updateTargetFromEvent(e);
      if (!lastTarget) {
        dispatch(
          setToaster({
            message: NO_BASE_MAP_UNDER_CURSOR_MESSAGE,
            isError: true,
          })
        );
        return;
      }
      dispatch(
        setBaseMapPointHeightPick({
          baseMapId: lastTarget.baseMapId,
          worldY: lastTarget.position.y,
        })
      );
    }

    function onPointerCancel() {
      downPos = null;
      isDragging = false;
    }

    function onKeyDown(e) {
      if (e.key !== "Escape") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // The dialog closes itself on Escape; the mode then stays armed.
      if (isDialogOpen()) return;
      e.preventDefault();
      e.stopPropagation();
      dispatch(setBaseMapPointHeightModeActive(false));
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
      <circle
        ref={snapCircleRef}
        r={SNAP_CIRCLE_RADIUS_PX}
        strokeWidth={SNAP_CIRCLE_STROKE_PX}
        fill="none"
        style={{ display: "none" }}
      />
    </svg>
  );
}
