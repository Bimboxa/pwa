import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import { Plane, Raycaster, Vector2, Vector3 } from "three";

import {
  clearReferencePointCoordBuffers,
  setReferencePointCoordAxis,
  setReferencePointCoordBuffer,
  setReferencePointPlacementModeActive,
} from "Features/threedEditor/threedEditorSlice";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import getUserAxesWorldDirections from "Features/threedEditor/utils/getUserAxesWorldDirections";
import useDrawingPreferredBaseMapId from "Features/threedDrawing/hooks/useDrawingPreferredBaseMapId";
import useVertexSnap from "Features/threedDrawing/hooks/useVertexSnap";
import { getMeshAdjacency } from "Features/threedDrawing/services/meshGraphStore";
import computeSnapTarget from "Features/threedDrawing/utils/computeSnapTarget";
import intersectAnnotationFace, {
  buildFacePlaneHit,
} from "Features/threedDrawing/utils/intersectAnnotationFace";
import findNearestEdgeSnap from "Features/threedDimensions/utils/findNearestEdgeSnap";
import intersectScene3d from "Features/scene3d/services/intersectScene3d";
import usePrepareScene3dPicking from "Features/scene3d/hooks/usePrepareScene3dPicking";
import intersectBaseMapPlane from "Features/threedBaseMapMove/utils/intersectBaseMapPlane";

import createReferencePointService from "../services/createReferencePointService";
import { REFERENCE_POINT_STYLE } from "../constants/referencePoints";
import {
  applyCoordBufferKey,
  applyTypedCoordsToWorld,
  hasTypedCoord,
} from "../utils/referencePointTypedCoords";
import { formatReferencePointCoords } from "../utils/referencePointUserCoords";

const COLOR_VERTEX = "#ff2d8d";
const COLOR_EDGE = "#2e7d32";
const COLOR_PLANE = "#1565c0";
const COLOR_GRID = "#6d4c41";
const COLOR_FREE = "#000000";
const COLOR_CROSS = "#90a4ae";
const COLOR_LOCK = "#ff1744";

const SNAP_CIRCLE_RADIUS_PX = 6;
const SNAP_CIRCLE_STROKE_PX = 2;
// A press that moves further than this is a camera orbit, not a click.
const DRAG_THRESHOLD_PX = 4;

const COLOR_BY_KIND = {
  VERTEX: COLOR_VERTEX,
  EDGE: COLOR_EDGE,
  PLANE: COLOR_PLANE,
  FACE: COLOR_PLANE,
  SCAN: COLOR_PLANE,
  GRID: COLOR_GRID,
  FREE: COLOR_FREE,
};

// 3D placement tool of the reference points (« Point de repère » command),
// mounted while threedEditor.referencePointPlacementMode is active.
// - pointer move: the point under the cursor, resolved EXACTLY like the
//   first point of a 3D drawing (computeSnapTarget, same callbacks as
//   DrawingOverlayThreed): vertex (existing reference points included) →
//   edge / its midpoint → point on a scan → node of the ground grid → the
//   surface under the cursor — a base map plane or the FACE of an annotation
//   already drawn, the nearest first — refined by the alignment with the
//   other vertices. Vertices / edges hidden behind that surface are no
//   targets. Off every surface: a free point on the horizontal plane of the
//   user frame origin. Shown as a snap ring, the cross helper of the plane
//   (an arm turns red when aligned), the ghost of the mark and the live
//   X / Y / Z readout.
// - typed coordinates (rectangle-sides pattern): X / Y / Z targets a user
//   coordinate, digits type it ("-" flips the sign, Backspace erases); a
//   typed coordinate is forced on the point, the others still follow the
//   cursor. The buffers live in threedEditor.referencePointPlacementMode and
//   are mirrored by the drawing helper (SectionReferencePointPlacementHelper).
// - click (no drag) or Enter: creates the reference point there; the typed
//   values are cleared, the tool stays armed.
// - Escape: clears the typed values, else exits the tool.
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

  const preferredBaseMapId = useDrawingPreferredBaseMapId();
  const preferredBaseMapIdRef = useRef(preferredBaseMapId);
  preferredBaseMapIdRef.current = preferredBaseMapId;

  const { findNearestSnap } = useVertexSnap({ active });
  // Points can land on the scan base maps, like the first point of a line.
  usePrepareScene3dPicking(active);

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
    let lastRect = null;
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
      const show = Boolean(target?.axisA && target?.axisB);
      [
        [crossARef, target?.axisA, target?.lockedAxes?.A],
        [crossBRef, target?.axisB, target?.lockedAxes?.B],
      ].forEach(([ref, axis, locked]) => {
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
        el.style.stroke = locked ? COLOR_LOCK : COLOR_CROSS;
        el.style.display = "block";
      });
    }

    // Surface under the cursor, the nearest first: a base map plane, the
    // face of an annotation, a scan base map (DrawingOverlayThreed's
    // intersectSurfaces for a first point).
    function intersectSurface(mNdc, userAxes, snapAxes) {
      const planHit = intersectBaseMapPlane(editor, mNdc, camera, {
        preferredBaseMapId: preferredBaseMapIdRef.current,
        axes: snapAxes,
      });
      let best = planHit;
      let bestDistance = planHit
        ? camera.position.distanceTo(planHit.position)
        : Infinity;
      // A sheet lying on the plan is coplanar with it: the face wins within
      // the tolerance.
      const faceHit = intersectAnnotationFace(editor, mNdc, camera, {
        axes: userAxes,
      });
      if (faceHit && faceHit.distance <= bestDistance + 2e-3) {
        best = faceHit;
        bestDistance = faceHit.distance;
      }
      const scanHit = intersectScene3d(editor, mNdc, camera);
      if (scanHit?.isPending) return scanHit;
      if (scanHit && scanHit.distance < bestDistance) {
        best = {
          ...buildFacePlaneHit(
            scanHit.position,
            scanHit.normal,
            { baseMapId: scanHit.baseMapId, distance: scanHit.distance },
            Math.max(0.5, scanHit.distance * 0.04)
          ),
          isFace: false,
          isScan: true,
        };
      }
      return best;
    }

    function computeTarget(canvasSize) {
      const userAxes = getUserAxesWorldDirections(frameRef.current.yawDeg);
      const snapAxes = userAxes.map((a) => ({ key: a.key, dir: a.dir }));
      let pending = false;
      // The cascade of the FIRST point of a 3D drawing (no last vertex).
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
        intersectPlane: (mNdc) => {
          const hit = intersectSurface(mNdc, userAxes, snapAxes);
          if (hit?.isPending) pending = true;
          return hit;
        },
        alignAdjacency: getMeshAdjacency(),
        axes: snapAxes,
        findGridNode: (mNdc, cam, sz) =>
          editor.sceneManager?.groundGridManager?.findSnap?.(mNdc, cam, sz) ??
          null,
      });
      if (snap?.position) return snap;
      // A scan still being prepared: no target rather than a point behind it.
      if (pending) return null;

      const [ox, oy, oz] = frameRef.current.axesOrigin ?? [0, 0, 0];
      anchor.set(ox, oy, oz);
      raycaster.setFromCamera(ndc, camera);
      horizontalPlane.setFromNormalAndCoplanarPoint(UP, anchor);
      if (raycaster.ray.intersectPlane(horizontalPlane, planeHit)) {
        return { position: planeHit.clone(), kind: "FREE" };
      }
      return null;
    }

    function getBuffers() {
      return store.getState().threedEditor.referencePointPlacementMode
        .coordBuffers;
    }

    // World position of the point to place: the target under the cursor
    // with the typed coordinates forced (null: nothing to place).
    function getFinalPosition() {
      const world = applyTypedCoordsToWorld(lastSnap?.position, getBuffers());
      return world ? new Vector3(world.x, world.y, world.z) : null;
    }

    // Draws the helpers from the cursor target and the typed coordinates.
    function renderHelpers() {
      const rect = lastRect ?? dom.getBoundingClientRect();
      const position = getFinalPosition();
      const screen = position ? toScreen(position, rect) : null;
      if (!screen) {
        hideAll();
        return;
      }
      // A typed coordinate moves the point off the snapped target: no snap
      // ring nor plane cross then.
      const typed = hasTypedCoord(getBuffers());
      const circle = snapCircleRef.current;
      if (circle) {
        circle.setAttribute("cx", screen.sx);
        circle.setAttribute("cy", screen.sy);
        circle.style.stroke = COLOR_BY_KIND[lastSnap?.kind] ?? COLOR_FREE;
        // A free point shows the bare ghost, no snap ring.
        circle.style.display =
          typed || !lastSnap || lastSnap.kind === "FREE" ? "none" : "block";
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
        label.textContent = formatReferencePointCoords(position);
        label.setAttribute("x", screen.sx + 16);
        label.setAttribute("y", screen.sy + 22);
        label.style.display = "block";
      }
      updateCross(typed ? null : lastSnap, rect);
    }

    async function createPoint() {
      if (creating) return;
      const position = getFinalPosition();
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
        dispatch(clearReferencePointCoordBuffers());
        renderHelpers();
      } catch (error) {
        console.error("[referencePoints] creation failed", error);
      } finally {
        creating = false;
      }
    }

    function onPointerMove(e) {
      if (downPos) {
        const dx = Math.abs(e.clientX - downPos.x);
        const dy = Math.abs(e.clientY - downPos.y);
        if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) isDragging = true;
      }
      const rect = dom.getBoundingClientRect();
      lastRect = rect;
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const canvasSize = { width: rect.width, height: rect.height };

      lastSnap = computeTarget(canvasSize);
      renderHelpers();
    }

    function onPointerLeave() {
      lastSnap = null;
      renderHelpers();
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
      if (!hadDown || wasDrag) return;
      createPoint();
    }

    function onPointerCancel() {
      downPos = null;
      isDragging = false;
    }

    function isTypingTarget(target) {
      const tag = target?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable;
    }

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      const mode = store.getState().threedEditor.referencePointPlacementMode;
      const consume = () => {
        e.preventDefault();
        e.stopPropagation();
      };

      if (e.key === "Escape") {
        consume();
        // First press drops the typed values, the next one exits.
        if (mode.currentAxis || hasTypedCoord(mode.coordBuffers)) {
          dispatch(clearReferencePointCoordBuffers());
          renderHelpers();
        } else {
          dispatch(setReferencePointPlacementModeActive(false));
        }
        return;
      }

      if (e.key === "Enter") {
        consume();
        createPoint();
        return;
      }

      // X / Y / Z: targets that coordinate (and clears its typed value).
      const letter = e.key.length === 1 ? e.key.toLowerCase() : "";
      if (["x", "y", "z"].includes(letter)) {
        consume();
        dispatch(setReferencePointCoordAxis(letter));
        renderHelpers();
        return;
      }

      const axis = mode.currentAxis;
      if (!axis) return;
      const buffer = applyCoordBufferKey(mode.coordBuffers[axis], e.key);
      if (buffer === null) return;
      consume();
      dispatch(setReferencePointCoordBuffer({ axis, buffer }));
      renderHelpers();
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
